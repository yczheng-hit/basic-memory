const words = new Intl.Segmenter("zh", { granularity: "word" });

const generic = new Set([
  "the", "and", "for", "with", "this", "that", "what", "how", "can", "you",
  "please", "help", "check", "fix", "update", "use", "look", "into", "from",
  "our", "now", "about", "project", "session", "sessions", "continue", "resume",
  "last", "previous", "work", "task", "code",
  "帮我", "一下", "看看", "现在", "这个", "那个", "我们", "之前", "上次",
  "继续", "项目", "工作", "任务", "问题", "怎么", "如何", "可以", "需要",
  "使用", "检查", "更新", "修改", "优化", "代码", "一下子", "看一下",
]);

function topicWords(text: string): Set<string> {
  const terms = new Set<string>();
  for (const { segment, isWordLike } of words.segment(text.toLowerCase())) {
    if (!isWordLike || generic.has(segment)) continue;
    if (segment.length >= 3 || /^\p{Script=Han}{2}$/u.test(segment)) {
      terms.add(segment);
    }
  }
  return terms;
}

// Only an explicit, topic-free handoff may fall back to recency.
function wantsRecent(request: string): boolean {
  const text = request.replace(/[.!。！]$/, "").trim();
  return /^请?(?:继续|接着)(?:上次|之前|刚才)?的?(?:工作|任务|会话|进度)?(?:吧|做)?$/.test(text)
    || /^(?:please )?(?:continue|resume|go on)(?: (?:the )?(?:last|previous) (?:session|task|work))?$/i.test(text)
    || /^pick up where we left off$/i.test(text);
}

/** Rank only the session section of the hook brief; never move graph data outside its fence. */
export function selectStartupBrief(brief: string, request: string, project?: string): string {
  if (!brief || !project || !request.trim()) return "";
  const lines = brief.split(/\r?\n/);
  const opening = lines.findIndex(line => /^`{3,}text$/.test(line));
  if (opening < 0) return "";
  const header = lines[opening + 1]?.split(" · ")[0];
  if (header !== `**Project:** ${project}`) return "";
  const fence = lines[opening].slice(0, -4);
  const closing = lines.indexOf(fence, opening + 1);
  if (closing < 0) return "";
  const data = lines.slice(opening + 1, closing);
  if (data.some(line => line.includes(fence))) return "";
  const section = data.findIndex(line => /^## Recent sessions \(\d+\)/.test(line));
  // Keep separately curated tasks and decisions, including read-only shared projects.
  if (section < 0) return data.some(line => line.startsWith("- ")) ? brief : "";

  const recent = wantsRecent(request);
  const topics = topicWords(request);
  const matches = new Map<string, { score: number; text: string }>();
  let i = section + 1;
  while (data[i]?.startsWith("- ")) {
    const label = data[i++];
    const excerpt = data[i]?.startsWith("  ") ? data[i++] : "";
    const source = label.lastIndexOf(" — ");
    if (source < 0) continue;
    const ref = label.slice(source + 3).trim();
    if (!ref || matches.has(ref)) continue;
    // Do not match on IDs, paths or generic checkpoint preambles.
    const title = label.slice(2, source).replace(/^Pi session [a-f0-9-]+$/i, "");
    const body = excerpt.replace(/^.*?Opening request: /, "");
    const terms = topicWords(title + " " + body);
    const score = recent ? 0 : [...topics].filter(word => terms.has(word)).length;
    if (recent || score > 0) matches.set(ref, { score, text: excerpt ? label + "\n" + excerpt : label });
  }
  const selected = [...matches.values()].sort((a, b) => b.score - a.score).slice(0, recent ? 1 : 2);
  const replacement = selected.length ? [
    `## Recent sessions (${selected.length}) — reference only`,
    ...selected.map(match => match.text),
  ] : [];
  data.splice(section, i - section, ...replacement);
  if (!data.some(line => line.startsWith("- "))) return "";
  return [...lines.slice(0, opening + 1), ...data, ...lines.slice(closing)].join("\n");
}
