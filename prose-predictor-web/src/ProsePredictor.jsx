import { useState, useRef } from "react";

// ---------------------------------------------------------------------------
// CONFIG: paste your Hugging Face Space URL here after you deploy the backend.
// Example: "https://vee-prose-predictor.hf.space"
// While it's empty, the app falls back to the built-in client-side tagger.
// ---------------------------------------------------------------------------
const API_BASE = "https://Codedbyvj-prose-predictor.hf.space";

// ---------------------------------------------------------------------------
// Client-side fallback tagger (used if API_BASE is empty or the request fails).
// Approximate; the spaCy backend is far more accurate.
// ---------------------------------------------------------------------------
const DETERMINERS = new Set(["the","a","an","this","that","these","those","my","your","his","her","its","our","their","some","any","no","each","every","another"]);
const PRONOUNS = new Set(["i","you","he","she","it","we","they","me","him","them","us","who","whom","which","what","myself","himself","herself","themselves","itself","one","ones"]);
const PREPOSITIONS = new Set(["in","on","at","by","for","with","about","against","between","into","through","during","before","after","above","below","from","up","down","of","off","over","under","onto","upon","within","without","toward","towards","across","behind","beyond","among"]);
const CONJUNCTIONS = new Set(["and","but","or","nor","so","yet","because","although","though","while","if","unless","since","whereas","when","where","whenever","wherever","as","than"]);
const AUX = new Set(["is","are","was","were","be","been","being","am","do","does","did","have","has","had","will","would","shall","should","can","could","may","might","must","ought"]);
const IRREGULAR_VERBS = new Set(["go","goes","went","gone","see","saw","seen","say","said","says","make","made","take","took","taken","come","came","know","knew","known","get","got","give","gave","given","find","found","think","thought","tell","told","become","became","leave","left","feel","felt","bring","brought","begin","began","keep","kept","hold","held","write","wrote","written","stand","stood","hear","heard","let","mean","meant","set","meet","met","run","ran","pay","paid","sit","sat","speak","spoke","lead","led","read","grow","grew","lose","lost","fall","fell","send","sent","build","built","understand","draw","drew","break","broke","spend","spent","rise","rose","drive","drove","buy","bought","wear","wore","choose","chose","eat","ate","fight","fought","throw","threw","catch","caught","deal","win","won","forget","seem","looked","look","turn","turned","want","wanted","use","used","try","tried","ask","asked","work","worked","call","called","need","move","moved","live","lived","believe","happen","provide","include","continue"]);
const COMMON_ADJ = new Set(["good","new","old","great","high","small","large","long","young","little","own","other","last","many","much","such","few","same","right","big","bad","dark","white","black","red","cold","warm","hot","strange","beautiful","happy","sad","poor","rich","true","false","deep","sweet","soft","hard","full","empty","quiet","loud","bright","heavy","light","clear","sharp","thick","thin","wide","tall","short","wild","gentle","fierce","calm","tired","eager","afraid","angry","kind","cruel","wise","brave","weak","strong","pale","fair","dear","grave","silent","golden","ancient","mighty"]);
const COMMON_ADV = new Set(["very","too","so","then","now","here","there","never","always","often","sometimes","soon","again","almost","quite","rather","just","even","still","yet","once","far","near","well","more","most","less","perhaps","indeed","however","therefore","thus","meanwhile","already","away","back","together","apart","alone","enough","only","also","instead","otherwise","forever"]);

function baseTag(w) {
  if (DETERMINERS.has(w)||PRONOUNS.has(w)||PREPOSITIONS.has(w)||CONJUNCTIONS.has(w)||AUX.has(w)) return "function";
  if (IRREGULAR_VERBS.has(w)) return "verb";
  if (COMMON_ADV.has(w)) return "adverb";
  if (COMMON_ADJ.has(w)) return "adjective";
  if (w.includes("'") && (w.endsWith("n't")||w.endsWith("'ll")||w.endsWith("'re")||w.endsWith("'ve")||w.endsWith("'m")||w.endsWith("'s")||w.endsWith("'d"))) return "function";
  if (w.endsWith("ly") && w.length>3) return "adverb";
  if (w.endsWith("est") && w.length>4) return "adjective";
  if (w.endsWith("er") && w.length>4 && !w.endsWith("ever")) return "adjective_or_noun";
  if (w.endsWith("ous")||w.endsWith("ful")||w.endsWith("ive")||w.endsWith("able")||w.endsWith("ible")||w.endsWith("ish")||w.endsWith("less")||w.endsWith("ic")||w.endsWith("ical")) return "adjective";
  if (w.endsWith("ing")||w.endsWith("ed")||w.endsWith("ize")||w.endsWith("ise")||w.endsWith("ate")||w.endsWith("ify")) return "verb";
  if (w.endsWith("tion")||w.endsWith("sion")||w.endsWith("ment")||w.endsWith("ness")||w.endsWith("ity")||w.endsWith("ship")||w.endsWith("hood")||w.endsWith("ism")||w.endsWith("ance")||w.endsWith("ence")) return "noun";
  return "noun";
}
function tagSequence(words) {
  const tags = [];
  for (let i=0;i<words.length;i++) {
    let t = baseTag(words[i]);
    const prev = i>0 ? words[i-1] : null;
    if (t==="adjective_or_noun") t = (prev && DETERMINERS.has(prev)) ? "noun" : "adjective";
    if (prev==="to" && t==="noun") t = "verb";
    if (prev && DETERMINERS.has(prev) && t==="verb" && !words[i].endsWith("ing")) t = "noun";
    tags.push(t);
  }
  return tags;
}
function countTextLocal(text) {
  const words = text.toLowerCase().match(/[a-z']+/g) || [];
  const tags = tagSequence(words);
  const counts = {noun:0,adjective:0,verb:0,adverb:0};
  for (const t of tags) if (counts[t]!==undefined) counts[t]++;
  const content = counts.noun+counts.adjective+counts.verb+counts.adverb;
  return { counts, content, word_count: words.length };
}
function scoreFrom(counts, content) {
  const descriptive = counts.noun+counts.adjective;
  const ratio = content ? descriptive/content : 0;
  const score = Math.round(Math.min(100, Math.max(0, (ratio-0.4)*250)));
  return { descriptive, active: counts.verb+counts.adverb, ratio, score };
}
function splitChaptersLocal(text) {
  const lines = text.split(/\r?\n/);
  const re = /^\s*(chapter|part|book)\s+([0-9]+|[ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty)\b/i;
  const chapters = []; let current = {title:"Opening",body:[]}; let found=false;
  for (const line of lines) {
    if (re.test(line)) { found=true; if (current.body.join("").trim()) chapters.push(current); current={title:line.trim().slice(0,60),body:[]}; }
    else current.body.push(line);
  }
  if (current.body.join("").trim()) chapters.push(current);
  if (!found || !chapters.length) return [{title:"Full text",text}];
  return chapters.map(c=>({title:c.title,text:c.body.join("\n")}));
}
function analyzeLocal(text) {
  const whole = countTextLocal(text);
  const overall = { ...whole, ...scoreFrom(whole.counts, whole.content) };
  const chs = splitChaptersLocal(text).map(c=>{
    const s = countTextLocal(c.text);
    return { title:c.title, ...s, ...scoreFrom(s.counts, s.content) };
  }).filter(c=>c.word_count>=20);
  return { overall, chapters: chs.length>1 ? chs : [] };
}

const BAR_COLORS = { noun:"#2e7d32", adjective:"#558b2f", verb:"#c62828", adverb:"#ef6c00" };

export default function ProsePredictor() {
  const [text, setText] = useState("");
  const [data, setData] = useState(null);
  const [fileName, setFileName] = useState("");
  const [loading, setLoading] = useState(false);
  const [engine, setEngine] = useState("");
  const fileRef = useRef(null);

  const loadFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => setText(String(reader.result || ""));
    reader.readAsText(file);
  };

  const run = async () => {
    if (text.trim().split(/\s+/).filter(Boolean).length < 50) {
      setData({ error: "Load or paste at least ~50 words." });
      return;
    }
    setLoading(true);
    // Try the backend first, fall back to local tagging on any failure.
    if (API_BASE) {
      try {
        const res = await fetch(`${API_BASE}/analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        const json = await res.json();
        if (json.error) { setData({ error: json.error }); setLoading(false); return; }
        setEngine("spaCy (backend)");
        setData(json);
        setLoading(false);
        return;
      } catch (err) {
        // fall through to local
      }
    }
    setEngine(API_BASE ? "built-in (backend unreachable)" : "built-in");
    setData(analyzeLocal(text));
    setLoading(false);
  };

  const verdictFor = (s) => (s >= 66 ? "Descriptive-leaning" : s >= 40 ? "Balanced" : "Action-leaning");
  const pct = (n, content) => (content ? ((n / content) * 100).toFixed(1) + "%" : "0%");
  const overall = data && !data.error ? data.overall : null;
  const chapters = data && !data.error ? data.chapters : [];
  const maxCh = chapters.length ? Math.max(...chapters.map(c=>c.score),1) : 1;

  return (
    <div style={{ maxWidth: 780, margin: "0 auto", padding: 24, fontFamily: "Georgia, serif", color: "#1a1a1a" }}>
      <h1 style={{ fontSize: 28, marginBottom: 4 }}>Prose Style Diagnostic</h1>
      <p style={{ color: "#666", fontSize: 14, marginTop: 0, fontFamily: "system-ui, sans-serif" }}>
        See how your writing balances description (nouns &amp; adjectives) against action
        (verbs &amp; adverbs). A craft lens inspired by research on literary style, not a
        prediction of sales.
      </p>

      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontFamily: "system-ui, sans-serif" }}>
        <button onClick={() => fileRef.current?.click()} style={{ padding: "10px 20px", fontSize: 14, background: "#fff", color: "#2a2a2a", border: "1px solid #999", borderRadius: 8, cursor: "pointer" }}>
          Upload .txt file
        </button>
        <input ref={fileRef} type="file" accept=".txt,text/plain" onChange={loadFile} style={{ display: "none" }} />
        {fileName && <span style={{ alignSelf: "center", fontSize: 13, color: "#666" }}>{fileName}</span>}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="…or paste text here. Chapter and Part headings are detected for per-chapter scoring."
        style={{ width: "100%", height: 180, padding: 12, marginTop: 12, fontSize: 15, fontFamily: "system-ui, sans-serif", border: "1px solid #ccc", borderRadius: 8, boxSizing: "border-box", resize: "vertical" }}
      />

      <button onClick={run} disabled={loading} style={{ marginTop: 12, padding: "10px 24px", fontSize: 15, fontFamily: "system-ui, sans-serif", background: loading ? "#888" : "#2a2a2a", color: "#fff", border: "none", borderRadius: 8, cursor: loading ? "default" : "pointer" }}>
        {loading ? "Analyzing…" : "Analyze"}
      </button>

      {data?.error && <p style={{ marginTop: 16, color: "#b00", fontFamily: "system-ui, sans-serif" }}>{data.error}</p>}

      {overall && (
        <div style={{ marginTop: 24, fontFamily: "system-ui, sans-serif" }}>
          <h2 style={{ fontSize: 18, fontFamily: "Georgia, serif" }}>Overall — {overall.word_count.toLocaleString()} words</h2>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12 }}>
            <span style={{ fontSize: 48, fontWeight: 700 }}>{overall.score}</span>
            <span style={{ color: "#666" }}>/ 100 · {verdictFor(overall.score)}</span>
          </div>
          <div style={{ marginTop: 12 }}>
            {["noun","adjective","verb","adverb"].map((k) => (
              <div key={k} style={{ marginBottom: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                  <span style={{ textTransform: "capitalize" }}>{k}s</span>
                  <span>{overall.counts[k]} ({pct(overall.counts[k], overall.content)})</span>
                </div>
                <div style={{ height: 8, background: "#eee", borderRadius: 4 }}>
                  <div style={{ height: 8, width: pct(overall.counts[k], overall.content), background: BAR_COLORS[k], borderRadius: 4 }} />
                </div>
              </div>
            ))}
          </div>
          {engine && <p style={{ fontSize: 12, color: "#aaa", marginTop: 8 }}>Analysis engine: {engine}</p>}
        </div>
      )}

      {chapters.length > 0 && (
        <div style={{ marginTop: 32, fontFamily: "system-ui, sans-serif" }}>
          <h2 style={{ fontSize: 18, fontFamily: "Georgia, serif" }}>By chapter</h2>
          <p style={{ fontSize: 13, color: "#888", marginTop: 0 }}>
            How the balance shifts across the book. Dips mark action-heavy stretches, peaks mark descriptive ones.
          </p>
          {chapters.map((c, i) => (
            <div key={i} style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14, marginBottom: 3 }}>
                <span style={{ fontWeight: 600 }}>{c.title}</span>
                <span style={{ color: "#666" }}>{c.score} · {verdictFor(c.score)} · {c.word_count.toLocaleString()}w</span>
              </div>
              <div style={{ height: 22, background: "#f0f0f0", borderRadius: 4 }}>
                <div style={{ height: 22, width: (c.score / maxCh) * 100 + "%", background: c.score >= 66 ? "#2e7d32" : c.score >= 40 ? "#f9a825" : "#c62828", borderRadius: 4, transition: "width .3s" }} />
              </div>
            </div>
          ))}
        </div>
      )}

      <p style={{ fontSize: 12, color: "#999", marginTop: 28, fontFamily: "system-ui, sans-serif", lineHeight: 1.5 }}>
        Inspired by Ashok, Feng &amp; Choi (2016), which linked writing style to Project Gutenberg
        download counts. Downloads measure popularity, not sales or literary quality. This tool
        describes your prose; it does not predict a book's success.
      </p>
    </div>
  );
}
