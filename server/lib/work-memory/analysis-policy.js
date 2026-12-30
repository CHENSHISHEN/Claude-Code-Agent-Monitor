/**
 * @file Conservative Work Memory candidate rules and the local structured model adapter.
 * @author Son Nguyen <hoangson091104@gmail.com>
 */

const { redactText } = require("./export-redaction");

const MODELS = ["local-rules-v1", "local-review-v1"];
const VERSION = "rules-2/schema-1/prompt-1";
const THRESHOLD = 0.9;
const MARGIN = 0.15;
const REASONS = [
  "explicit_reference",
  "trusted_dispatch",
  "same_turn_context",
  "candidate_overlap",
  "ambiguous",
  "new_intent",
  "routine",
  "unknown",
];
const DECISIONS = ["link", "review", "new", "skip"];
const ISSUE = /\b[A-Z][A-Z0-9]{1,14}-\d+\b|#\d+\b/g;
const CONTINUATION = /^(?:继续|接着|第二个方案|按上面的|continue|go on|option two)[.!。！\s]*$/i;
const ROUTINE = /(?:\bok\b|healthy|all clear|no issues|success|正常|已恢复)/i;
const AMBIGUOUS = /^(?:继续昨天那个|继续刚才那个|continue yesterday|keep going with that)/i;
const FAILURE = /(?:fail|timeout|error|critical|unhealthy|异常|失败|超时)/i;
const normalize = (text) => text.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
const isContinuation = (text) => CONTINUATION.test(text.trim());
const issues = (text) => [...new Set(text.match(ISSUE) || [])];
const LIST_PREFIX = /^(?:[-*+•]\s+|(?:\d+|[一二三四五六七八九十]+)[.)、]\s*)/u;
const DECORATION =
  /^(?:(?:\[[ xX]\]|\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*)+/u;
const HEADING_PREFIX = /^#{1,6}\s+/;
const DETAIL_LABEL =
  /^(?:(?:repro(?:duction)? steps|steps to reproduce|steps|复现步骤|操作步骤)|(?:context|background|cause|symptom|details?|notes?|acceptance(?: criteria)?|criteria|expected|actual|example|conditions?|logs?|背景|原因|现象|说明|备注|详情|验收(?:标准)?|预期|实际|示例|例子|条件|日志|限制))\s*(?::|$)/i;
const STEP_LABEL =
  /^(?:repro(?:duction)? steps|steps(?: to reproduce)?|复现步骤|操作步骤)\s*(?::|$)/i;
const REQUEST_PREFIX =
  /^(?:(?:please|kindly|(?:could|would|can) you(?: please)?)\s+|(?:麻烦|辛苦|请帮忙|请帮我|请)\s*)/i;
const DIRECTIVE =
  /^(?:修复|修正|重构|新增|创建|添加|设计|制作|排查|实现|更新|部署|移除|审核|检查|核对|分析|完成|处理|验证|另做|另加|另开|fix\b|refactor\b|design\b|implement\b|add\b|build\b|create\b|investigate\b|audit\b|review\b|remove\b|update\b|deploy\b|complete\b|verify\b|validate\b|check\b)/i;
const EXPLANATION =
  /^(?:the (?:issue|error|problem|failure) (?:occurs|happens|appears)\b|(?:该|此)(?:问题|错误|现象)(?:出现在|发生在|表现为))/i;
const INDEPENDENT_CUE =
  /(?:^|[,:，。.!?]\s*)(?:please\s+|(?:could|would|can) you\s+|(?:麻烦|辛苦|请)\s*)*(?:另外|另做|另加|另开|另行|再做|独立(?:的|任务)|单独|新任务|separately\b|separate (?:task|request|deliverable)\b|also\b|another\b|new (?:task|request|deliverable)\b)/iu;
const INLINE_COORDINATION =
  /(?:\band also\b|\bas a separate task\b|\bin a separate (?:task|request|project)\b|以及另|并另外|并另做|另外再)/i;
const INLINE = /(`+)([^`\r\n]+)\1|[;；]/g;

// Project qualifiers are scope evidence, not topic tokens. Only a current-project
// pointer or an exact project label can authorize further intent matching.
const PROJECT_WORD = /项目|仓库|工作区|\b(?:project|workspace|repository|repo)\b/i;
const OTHER_PROJECT =
  /(?:另(?:一)?个|另一|其他|其它|别的|不同的?|独立的?|外部(?:的)?)(?:独立(?:的)?|\s)*(?:项目|仓库|工作区)|\b(?:the )?(?:other|another|different|separate|external)\s+(?:project|workspace|repository|repo)\b/i;
const EXCLUDED_PROJECT =
  /(?:排除|不在|不要改动|而非)(?:该|本|当前)?(?:项目|仓库|工作区)|\b(?:outside|except|instead of|not (?:in|for|within|on)) (?:the )?(?:(?:current|same) )?(?:project|workspace|repository|repo)\b/i;
const CURRENT_PROJECT =
  /(?:在)?(?:本|此|当前(?:的)?|同一(?:个|的)?)(?:项目|仓库|工作区)(?:内|中|里)?(?:的)?|(?:\b(?:in|for|within|on)\s+)?\b(?:this|the current|the same|our)\s+(?:project|workspace|repository|repo)\b(?:['’]s)?/gi;
const NAMED_PROJECT =
  /(?:\b(?:in|for|within|on)\s+)?(?:\b(?:project|workspace|repository|repo)\b\s+|(?:在|为)?(?:项目|仓库|工作区)\s*(?::\s*)?)(?:"([^"\r\n]{1,80})"|[「“]([^」”\r\n]{1,80})[」”]|([a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*))(?:(?:\s*的)|(?:['’]s))?/gi;
const REFERENCES_ONLY =
  /^(?:reference only|comparison only|仅作(?:对照|参考)|仅供(?:对照|参考))\s*:\s*/i;

function projectClause(content) {
  const normalized = content.normalize("NFKC");
  if (!PROJECT_WORD.test(normalized) && !REFERENCES_ONLY.test(normalized)) {
    return { prose: content, projects: [], projectUnclear: false };
  }
  const projects = new Set();
  const referenceNote = REFERENCES_ONLY.test(normalized);
  const prose = normalized
    .replace(REFERENCES_ONLY, "")
    .replace(CURRENT_PROJECT, "")
    .replace(NAMED_PROJECT, (_match, quoted, marked, bare) => {
      projects.add(normalize(quoted ?? marked ?? bare));
      return "";
    })
    .trim();
  const projectUnclear =
    OTHER_PROJECT.test(normalized) || EXCLUDED_PROJECT.test(normalized) || PROJECT_WORD.test(prose);
  if (
    referenceNote &&
    !projectUnclear &&
    projects.size <= 1 &&
    issues(prose).length <= 1 &&
    (projects.size || issues(prose).length) &&
    !prose.replace(ISSUE, "").replace(/[\s().]+/g, "")
  ) {
    return { prose: "", projects: [], projectUnclear: false, referenceOnly: true };
  }
  return { prose: referenceNote ? normalized : prose, projects: [...projects], projectUnclear };
}

function intentStructure(text) {
  const parts = [];
  let literalBlock = false;
  let fence = "";
  for (const line of text.matchAll(/[^\r\n]+/g)) {
    const trimmed = line[0].trim();
    const fenceMarker = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (
        fenceMarker?.[1][0] === fence[0] &&
        fenceMarker[1].length >= fence.length &&
        !fenceMarker[2].trim()
      )
        fence = "";
      continue;
    }
    if (fenceMarker || /^>/.test(trimmed)) {
      literalBlock = true;
      fence = fenceMarker?.[1] ?? "";
      continue;
    }

    let partStart = 0;
    let cursor = 0;
    let prose = "";
    const append = (end) => {
      const raw = line[0].slice(partStart, end);
      const value = raw.trim();
      const content = (prose + line[0].slice(cursor, end)).trim();
      if (!value) return;
      const project = projectClause(content);
      if (project.referenceOnly) {
        literalBlock = true;
        return;
      }
      const start = line.index + partStart + raw.indexOf(value);
      parts.push({
        span: [start, start + value.length],
        ...project,
        semicolon: partStart > 0,
      });
    };
    for (const token of line[0].matchAll(INLINE)) {
      if (token[1]) {
        // References may be formatted as inline code. Other code cannot supply ownership.
        const value = token[2].trim();
        prose += line[0].slice(cursor, token.index) + (issues(value)[0] === value ? value : " ");
      } else {
        append(token.index);
        partStart = token.index + token[0].length;
        prose = "";
      }
      cursor = token.index + token[0].length;
    }
    append(line[0].length);
  }
  return { parts, literalBlock, unclosedFence: Boolean(fence) };
}

// Parse evidence within a clause independently of the label or courtesy wrapper.
const CLAUSE_BREAK =
  /[,，:：。!?！？]+|\.(?=\s|$)|\b(?:and|then|also)\b|(?:并且|以及|然后|同时|(?<!合)并(?!发|行|集|联|列))/i;
const SUBJECT = [
  /筛选|日期|\b(?:filters?|selected dates)\b/i,
  /订单|\borders?\b/i,
  /日期|上月|\b(?:dates?|date range)\b/i,
  /列表|\blists?\b/i,
];
const STATE_REQUEST =
  /^(?:保留|保持|维持|恢复|显示|展示|隐藏|preserve\b|keep\b|retain\b|restore\b|show\b|display\b|hide\b)/i;
const STATE_OBJECT =
  /^(?:(?:当前|已选|这次选择的|现有的?|原有的?|用户的?|历史)?(?:筛选(?:器|条件|状态|值|结果)?|日期(?:范围)?|选择(?:状态)?|订单列表|列表(?:状态)?)|(?:(?:the|chosen|current|selected|existing|previous|date|order)\s+)*(?:filters?|dates?|selection|filter state|order list|list state))$/i;
const STATE_OBSERVATION =
  /(?:(?:保留|为空|消失|重置|未显示|不显示|可见|丢失|不变)(?:了)?$|\b(?:persists?|resets?|disappears?|is empty|are absent|no results are returned)(?: (?:on|after|during) (?:reload|refresh|reopening))?$)/i;
const IMPLICIT_FACT =
  /^(?:(?:前天|昨天|今天|上周|本周|上月)(?:上线|发布|更新|部署)?后(?:发生|出现)|(?:(?:[Tt]he )?(?:fixture|sample|example) (?:[a-z]+ ){1,4}(?:is|are) [A-Z0-9+/-]{1,20})|is (?:fixture|example) (?:text|output))$/;
const REOPEN = /^(?:(?:刷新|重载|重新打开|再次打开)后?(?:(?:仍然|仍|会|能))?)/;
const REOPEN_RESULT = /^(?:可见|仍可见|不丢失|保留(?:原有|之前|当前)?(?:选择|设置|状态))$/;
const INCIDENT_FACT =
  /^(?:the (?:issue|error|problem|failure) (?:occurs|happens|appears) (?:on|after|during) (?:refresh|reload|reopening)|(?:该|此)(?:问题|错误|现象)(?:发生在|出现在)(?:刷新|重载|打开)(?:时|之后|后))$/i;
const TIME_CONDITION = /^(?:当.+时|如果|若|仅当|when\b|if\b|unless\b|provided that\b)/i;
const EMPTY_CONDITION =
  /^(?:(?:如果|若|当)(?:列表|结果|记录|数据)(?:为空|不存在|没有结果)(?:时)?|(?:if|when) (?:no (?:results|records) (?:are (?:returned|available)|appear)|(?:the )?(?:filters?|list|result set|records) (?:is|are) (?:empty|absent)))$/i;
const EMPTY_RESULT =
  /^(?:(?:展示|显示)空状态|(?:show|display|keep) (?:the |an |existing )*(?:empty state))$/i;
const REPRO_ACTION =
  /^(?:打开|切换|选择|点击|返回|刷新|重载|open\b|switch\b|select\b|click\b|go back\b|reload\b|refresh\b)/i;
const REPRO_NO_SUBJECT =
  /^(?:刷新|重载|返回|打开列表|选择(?:上月|今天|昨天)|(?:open|reload|refresh) the list|reload|refresh|go back)$/i;

function structuralContent(text) {
  return text
    .normalize("NFKC")
    .replace(HEADING_PREFIX, "")
    .replace(LIST_PREFIX, "")
    .replace(DECORATION, "")
    .trim();
}

function sharesSubject(text, opening) {
  if (SUBJECT.some((concept) => concept.test(text) && concept.test(opening))) return true;
  const words = new Set(tokens(opening.replace(ISSUE, "")));
  return tokens(text.replace(ISSUE, "")).some((word) => words.has(word) && word !== "the");
}

function coveredAttachment(clause, opening, emptyCondition) {
  const body = clause.replace(REQUEST_PREFIX, "");
  if (INDEPENDENT_CUE.test(body)) return false;
  const state = body.replace(REOPEN, "");
  const grounded = sharesSubject(state, opening);
  const request = state.match(STATE_REQUEST);
  if (request) {
    return (
      (grounded && STATE_OBJECT.test(state.slice(request[0].length).trim())) ||
      (emptyCondition && EMPTY_RESULT.test(state))
    );
  }
  return (
    IMPLICIT_FACT.test(body) ||
    INCIDENT_FACT.test(body) ||
    (state !== body && REOPEN_RESULT.test(state)) ||
    (grounded && STATE_OBSERVATION.test(state))
  );
}

function coveredClauses(units, opening) {
  if (units.length > 1 && TIME_CONDITION.test(units[0])) {
    const [condition, ...consequences] = units;
    const emptyCondition = EMPTY_CONDITION.test(condition);
    return (
      (emptyCondition || sharesSubject(condition, opening)) &&
      consequences.every((unit) => coveredAttachment(unit, opening, emptyCondition))
    );
  }
  return units.every((unit) => coveredAttachment(unit, opening, false));
}

function clauses(text) {
  return text
    .split(CLAUSE_BREAK)
    .map((unit) => unit.trim())
    .filter(Boolean);
}

function unresolvedIntents(text) {
  const { parts, unclosedFence } = intentStructure(text);
  if (unclosedFence) return true;
  if (!parts.length) return false;
  const prose = parts.map((part) => part.prose).join("\n");
  if (issues(prose).length > 1 || INLINE_COORDINATION.test(prose)) return true;

  const [opening, ...additional] = parts;
  const [subject = "", ...openingTail] = clauses(structuralContent(opening.prose));
  if (!coveredClauses(openingTail, subject)) return true;
  const reference = issues(subject)[0];
  let inSteps = false;
  let previousEnd = opening.span[1];
  for (const part of additional) {
    const gap = text.slice(previousEnd, part.span[0]).replace(/\r\n/g, "\n");
    previousEnd = part.span[1];
    const content = structuralContent(part.prose);
    if (!content) continue;
    const detail = content.match(DETAIL_LABEL);
    const body = detail ? content.slice(detail[0].length).trim() : content;
    const units = clauses(body);
    if (part.semicolon || issues(part.prose).some((id) => id !== reference)) return true;
    if (
      inSteps &&
      LIST_PREFIX.test(part.prose.normalize("NFKC")) &&
      !/\n[ \t]*\n/.test(gap) &&
      units.length === 1 &&
      REPRO_ACTION.test(body) &&
      !INDEPENDENT_CUE.test(body) &&
      (sharesSubject(body, subject) || REPRO_NO_SUBJECT.test(body))
    )
      continue;
    inSteps = STEP_LABEL.test(content);
    // A label or condition describes the clause's role. It does not establish ownership.
    if (!detail && !TIME_CONDITION.test(body) && !EXPLANATION.test(body)) return true;
    if (!coveredClauses(units, subject)) return true;
  }
  return false;
}

function projectRequirements(text) {
  const { parts } = intentStructure(text);
  const projects = [...new Set(parts.flatMap((part) => part.projects))];
  return { projects, unresolved: projects.length > 1 || parts.some((part) => part.projectUnclear) };
}

function matchesProject(requirements, item) {
  return (
    !requirements.unresolved &&
    requirements.projects.every((label) =>
      item?.projects.some((project) => normalize(project) === label)
    )
  );
}

function tokens(text) {
  const normalized = normalize(text);
  const parts = normalized.match(/[\p{Script=Han}]+|[a-z0-9_./#-]{2,}/gu) || [];
  return [
    ...new Set(
      parts.flatMap((part) =>
        /\p{Script=Han}/u.test(part)
          ? Array.from({ length: Math.max(0, part.length - 1) }, (_, index) =>
              part.slice(index, index + 2)
            )
          : [part]
      )
    ),
  ].slice(0, 24);
}

function targets(text) {
  if (!text || issues(text).length < 2) return [null];
  const { parts, literalBlock } = intentStructure(text);
  const references = parts.map((part) => issues(part.prose));
  // A split must account for every substantive fragment. An unattributed fragment stays in review.
  return !literalBlock &&
    parts.length > 1 &&
    parts.length <= 5 &&
    parts.every(
      ({ prose, projectUnclear, projects }, index) =>
        !projectUnclear &&
        projects.length <= 1 &&
        references[index].length === 1 &&
        DIRECTIVE.test(structuralContent(prose).replace(REQUEST_PREFIX, "")) &&
        !unresolvedIntents(prose)
    ) &&
    new Set(references.flat()).size === parts.length
    ? parts.map((part) => part.span)
    : [null];
}

function score(text, prior, item) {
  const goal = item.title + " " + item.objective;
  const goalTokens = new Set(tokens(goal));
  const words = tokens(text);
  const lexical = words.filter((word) => goalTokens.has(word)).length / Math.max(1, words.length);
  const title = normalize(item.title);
  const explicitProse = intentStructure(text)
    .parts.map((part) => part.prose)
    .join("\n");
  const explicit =
    issues(explicitProse).some((issue) => issues(goal).includes(issue)) ||
    (title.length >= 6 && normalize(explicitProse).includes(title));
  const inherited =
    prior &&
    isContinuation(text) &&
    !unresolvedIntents(prior) &&
    (issues(prior).some((issue) => issues(goal).includes(issue)) ||
      (title.length >= 6 && normalize(prior).includes(title)));
  if (explicit) return { score: 0.99, reason: "explicit_reference" };
  if (inherited) return { score: 0.94, reason: "same_turn_context" };
  return { score: Math.min(0.8, lexical * 0.8), reason: "candidate_overlap" };
}

function safeText(text, maximum = 1000) {
  return redactText(text, { redactions: 0 }).slice(0, maximum);
}

function localModel(name) {
  if (!MODELS.includes(name)) throw new Error("MODEL_UNAVAILABLE");
  return {
    async classify(input) {
      const top = input.candidates[0];
      const second = input.candidates[1];
      const reliable = top?.score > THRESHOLD && top.score - (second?.score || 0) >= MARGIN;
      const routine =
        input.origin === "bot" &&
        ROUTINE.test(input.text.trim()) &&
        !FAILURE.test(input.text) &&
        !(reliable && top.reason === "trusted_dispatch");
      const ambiguous = AMBIGUOUS.test(input.text.trim());
      const decision = routine
        ? "skip"
        : ambiguous
          ? "review"
          : reliable && name === "local-rules-v1"
            ? "link"
            : top
              ? "review"
              : input.text.length > 35
                ? "new"
                : "skip";
      return {
        decision,
        candidate_item_id: decision === "link" || decision === "review" ? (top?.id ?? null) : null,
        intent: decision === "skip" ? "none" : decision === "new" ? "new" : "continue",
        evidence_refs: decision === "skip" ? [] : [input.segment.id],
        span: decision === "skip" ? null : input.segment.span,
        continuation: top?.reason === "same_turn_context",
        conflicts: [],
        confidence: reliable ? 0.98 : top ? 0.72 : 0.55,
        reason: routine
          ? "routine"
          : ambiguous
            ? "ambiguous"
            : reliable
              ? top.reason
              : top
                ? "ambiguous"
                : decision === "new"
                  ? "new_intent"
                  : "unknown",
      };
    },
  };
}

function validateOutput(value, input) {
  const keys = [
    "decision",
    "candidate_item_id",
    "intent",
    "evidence_refs",
    "span",
    "continuation",
    "conflicts",
    "confidence",
    "reason",
  ];
  if (
    !value ||
    typeof value !== "object" ||
    Array.isArray(value) ||
    Object.keys(value).length !== keys.length ||
    keys.some((key) => !Object.hasOwn(value, key)) ||
    !DECISIONS.includes(value.decision) ||
    !REASONS.includes(value.reason) ||
    !["none", "new", "continue"].includes(value.intent) ||
    !Array.isArray(value.conflicts) ||
    value.conflicts.length > 4 ||
    value.conflicts.some((conflict) => !["scope", "ambiguity", "context"].includes(conflict)) ||
    typeof value.continuation !== "boolean" ||
    !Number.isFinite(value.confidence) ||
    value.confidence < 0 ||
    value.confidence > 1 ||
    (value.candidate_item_id !== null
      ? !["link", "review"].includes(value.decision) ||
        !input.candidates.some((candidate) => candidate.id === value.candidate_item_id)
      : value.decision === "link") ||
    JSON.stringify(value.evidence_refs) !==
      JSON.stringify(value.decision === "skip" ? [] : [input.segment.id]) ||
    JSON.stringify(value.span) !==
      JSON.stringify(value.decision === "skip" ? null : input.segment.span)
  )
    throw new Error("INVALID_MODEL_OUTPUT");
  if (input.unresolvedIntents || input.ownershipUnresolved)
    return {
      ...value,
      decision: "review",
      candidate_item_id: null,
      intent: "continue",
      evidence_refs: [input.segment.id],
      span: input.segment.span,
      continuation: false,
      confidence: 0,
      reason: "ambiguous",
    };
  const lead = input.candidates[0];
  if (
    value.decision === "link" &&
    (value.intent !== "continue" ||
      !lead ||
      value.reason !== lead.reason ||
      !["explicit_reference", "trusted_dispatch", "same_turn_context"].includes(value.reason) ||
      value.continuation !== (value.reason === "same_turn_context") ||
      (value.continuation && !input.prior) ||
      value.conflicts.length)
  )
    return { ...value, decision: "review", reason: "ambiguous" };
  return value;
}

function canAutoLink(output, input) {
  const [top, second] = input.candidates;
  return (
    output.decision === "link" &&
    output.intent === "continue" &&
    output.reason === top?.reason &&
    output.continuation === (output.reason === "same_turn_context") &&
    (!output.continuation || Boolean(input.prior)) &&
    !input.unresolvedIntents &&
    !input.ownershipUnresolved &&
    top?.id === output.candidate_item_id &&
    top.score > THRESHOLD &&
    top.score - (second?.score || 0) >= MARGIN &&
    output.confidence > THRESHOLD &&
    !output.conflicts.length &&
    input.complete &&
    input.origin !== "unknown"
  );
}

module.exports = {
  MODELS,
  VERSION,
  tokens,
  targets,
  isContinuation,
  unresolvedIntents,
  projectRequirements,
  matchesProject,
  score,
  safeText,
  localModel,
  validateOutput,
  canAutoLink,
};
