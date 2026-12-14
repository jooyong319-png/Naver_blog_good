"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Check,
  CheckCheck,
  ChevronRight,
  Clipboard,
  Copy,
  ExternalLink,
  Flower2,
  Heart,
  History,
  Leaf,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  RefreshCw,
  Settings2,
  Sparkles,
  X,
} from "lucide-react";
import {
  extractBlogIds,
  postKey,
  blogIdFromUrl,
} from "@/lib/blog-ids";
import { DEFAULT_COMMENT_PROMPT, MAX_COMMENT_PROMPT } from "@/lib/comment-prompt";
import { demoVisits } from "@/lib/demo";
import type { Failure, Settings, Visit } from "@/lib/types";

async function api<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(125000),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error || "요청을 처리하지 못했어요.");
  return result;
}
function Berry({ small = false }: { small?: boolean }) {
  return (
    <span className={`berry ${small ? "small" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 64 64">
        <path
          d="M18 25C5 33 22 55 32 59c10-4 27-26 14-34-5-3-10-1-14 1-4-2-9-4-14-1"
          fill="currentColor"
        />
        <path d="m32 27-15-9 13 1 3-13 5 13 12-2-12 11" fill="#52745d" />
        <g fill="#fff7e9">
          <ellipse cx="23" cy="34" rx="1.4" ry="2.1" />
          <ellipse cx="36" cy="33" rx="1.4" ry="2.1" />
          <ellipse cx="29" cy="44" rx="1.4" ry="2.1" />
          <ellipse cx="41" cy="42" rx="1.4" ry="2.1" />
          <ellipse cx="33" cy="52" rx="1.4" ry="2.1" />
        </g>
      </svg>
    </span>
  );
}

export default function Workspace() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [tab, setTab] = useState<"work" | "history" | "settings">("work");
  const [commentPrompt, setCommentPrompt] = useState(DEFAULT_COMMENT_PROMPT);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const [input, setInput] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [demo, setDemo] = useState(false);
  const [filter, setFilter] = useState("pending");
  const [failures, setFailures] = useState<Failure[]>([]);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 0, id: "" });
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [connectionError, setConnectionError] = useState("");
  const cancel = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  async function refresh() {
    try {
      const data = await api<Settings>("/api/session");
      setSettings(data);
      setConnectionError("");
      if (data.authenticated) setVisits(await api<Visit[]>("/api/visits"));
    } catch (error) {
      setConnectionError((error as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 6500);
    return () => clearTimeout(t);
  }, [notice]);

  function extract() {
    const found = extractBlogIds(input, settings?.owner || "ddal_ki-");
    setIds(found);
    setSelected(found);
    setNotice(
      found.length
        ? `${found.length}명의 이웃을 찾았어요. 본인과 중복은 제외했어요.`
        : "블로그 주소가 없어요. 위 입력란에 네이버 블로그 주소를 붙여넣어 주세요.",
    );
  }
  async function generate(targets = selected) {
    if (busy || !targets.length) return;
    if (!settings?.authenticated || !settings.ready) {
      setTab("settings");
      setNotice("먼저 연결 설정과 입장을 완료해 주세요.");
      return;
    }
    setDemo(false);
    setBusy(true);
    cancel.current = false;
    setFailures([]);
    setFilter("all");
    let completed = 0;
    for (const id of targets.slice(0, 50)) {
      if (cancel.current) break;
      setProgress({
        current: completed,
        total: Math.min(targets.length, 50),
        id,
      });
      try {
        const result = await api<Visit>("/api/recommend", "POST", {
          blogId: id,
          prompt: commentPrompt,
        });
        setVisits((old) => [
          result,
          ...old.filter((v) => postKey(v) !== postKey(result)),
        ]);
      } catch (error) {
        setFailures((old) => [
          ...old,
          { blogId: id, error: (error as Error).message },
        ]);
      }
      completed++;
    }
    setProgress((old) => ({ ...old, current: completed }));
    setBusy(false);
    setNotice(
      cancel.current
        ? "진행 중인 글까지 처리하고 멈췄어요."
        : "목록 확인을 마쳤어요. 결과와 읽지 못한 글을 확인해 주세요.",
    );
  }
  async function save(next: Visit) {
    if (demo) {
      setVisits((old) =>
        old.map((v) => (postKey(v) === postKey(next) ? next : v)),
      );
      return;
    }
    await api("/api/visits", "PATCH", {
      key: postKey(next),
      comment: next.comment,
      done: next.done,
    });
    setVisits((old) =>
      old.map((v) => (postKey(v) === postKey(next) ? next : v)),
    );
  }
  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoginBusy(true);
    try {
      await api("/api/session", "POST", { password });
      setPassword("");
      setDemo(false);
      await refresh();
      setTab("work");
      setNotice("어서 오세요. 오늘의 답방을 시작해 볼까요?");
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setLoginBusy(false);
    }
  }
  function startDemo() {
    if (busy) {
      setNotice("진행 중인 추천이 끝나면 예시를 열 수 있어요.");
      return;
    }
    setDemo(true);
    setVisits(demoVisits.map((v) => ({ ...v })));
    setTab("work");
    setFilter("pending");
    setFailures([]);
    setNotice(
      "가상의 글로 구성한 화면 예시예요. 실제 AI 호출이나 블로그 방문은 하지 않아요.",
    );
  }
  async function endDemo() {
    setDemo(false);
    setVisits([]);
    await refresh();
  }
  const done = visits.filter((v) => v.done).length;
  const shown = visits.filter(
    (v) => filter === "all" || (filter === "done" ? v.done : !v.done),
  );

  return (
    <div className="app-shell">
      <div
        className="floating-menu"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
        }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setMenuOpen(false);
            menuTrigger.current?.focus();
          }
        }}
      >
        {menuOpen && (
          <nav id="floating-navigation" className="floating-menu-panel" aria-label="주 메뉴">
            <div className="floating-menu-title">
              <LockKeyhole size={14} aria-hidden="true" />
              네이버 댓글 자동 써주기
            </div>
            {([
              { id: "work", label: "오늘의 답방", Icon: BookOpen },
              { id: "history", label: "답방 기록", Icon: History },
              { id: "settings", label: "연결 설정", Icon: Settings2 },
            ] as const).map(({ id, label, Icon }) => (
              <button
                key={id}
                className={tab === id ? "floating-menu-item active" : "floating-menu-item"}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => {
                  setTab(id);
                  if (id === "history") setFilter("all");
                  setMenuOpen(false);
                  menuTrigger.current?.focus();
                }}
              >
                <Icon size={20} aria-hidden="true" />
                {label}
              </button>
            ))}
          </nav>
        )}
        <button
          ref={menuTrigger}
          className="floating-menu-trigger"
          aria-label={menuOpen ? "메뉴 닫기" : "메뉴 열기"}
          aria-expanded={menuOpen}
          aria-controls="floating-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X size={26} aria-hidden="true" /> : <Berry />}
        </button>
      </div>
      <div className="main-wrap">
        <header className="topbar">
          <div>
            <span className="topbar-flower">
              <Flower2 size={17} />
            </span>
            네이버 댓글 자동 써주기
          </div>
        </header>
        <main id="main">
          {tab !== "work" && (
            <div className="page-heading">
              <h1>
                {tab === "history"
                  ? "차곡차곡, 답방 기록"
                  : "내 공간을 준비해요"}
              </h1>
              <p>
                {tab === "history"
                  ? "수정한 댓글과 완료한 답방을 여기에서 다시 찾아보세요."
                  : "한 번 연결해 두면, 다음부터는 가볍게 시작할 수 있어요."}
              </p>
            </div>
          )}
          {connectionError && (
            <div className="alert" role="alert">
              {connectionError}
              <button className="text-button" onClick={() => void refresh()}>
                다시 연결
              </button>
            </div>
          )}
          {demo && (
            <div className="demo-banner">
              <Sparkles size={17} />
              <span>
                <strong>예시 둘러보기</strong> · 가상의 글과 댓글이에요. 실제
                기록과 분리돼 있어요.
              </span>
              <button onClick={() => void endDemo()}>
                예시 닫기
                <X size={15} />
              </button>
            </div>
          )}
          {tab === "settings" ? (
            <section className="settings-grid">
              <div className="panel settings-panel">
                <div className="section-icon">
                  <LockKeyhole />
                </div>
                <h2>
                  {settings?.authenticated
                    ? "입장 완료"
                    : "내 답방 노트에 입장하기"}
                </h2>
                <p>전용 비밀번호로 나만의 기록을 안전하게 보관해요.</p>
                {settings?.authenticated ? (
                  <button
                    className="secondary"
                    onClick={async () => {
                      try {
                        await api("/api/session", "DELETE");
                        setVisits([]);
                        setDemo(false);
                        await refresh();
                      } catch (e) {
                        setNotice((e as Error).message);
                      }
                    }}
                  >
                    <LogOut size={16} />
                    로그아웃
                  </button>
                ) : (
                  <form onSubmit={login}>
                    <label htmlFor="password">입장 비밀번호</label>
                    <input
                      id="password"
                      type="password"
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      disabled={!settings?.configured}
                    />
                    <button
                      className="primary"
                      disabled={!settings?.configured || loginBusy}
                    >
                      {loginBusy ? (
                        <LoaderCircle className="spin" size={17} />
                      ) : (
                        <LockKeyhole size={17} />
                      )}
                      입장하기
                    </button>
                  </form>
                )}
                <p className="fine-print">
                  {settings?.configured
                    ? "입장 상태는 이 브라우저에서 7일간 유지돼요."
                    : "아직 서버 연결 전이에요. 아래 예시로 화면을 먼저 둘러볼 수 있어요."}
                </p>
                <button className="text-button" onClick={startDemo}>
                  예시로 둘러보기
                  <ArrowRight size={15} />
                </button>
              </div>
              <div className="panel settings-panel">
                <h2>연결 상태</h2>
                <p>배포 설정을 마치면 실제 댓글을 만들 수 있어요.</p>
                {["입장 비밀번호", "기록 저장소", "AI 연결"].map((name) => (
                  <div className="connection-row" key={name}>
                    <span>{name}</span>
                    <span
                      className={
                        !settings || settings.missing.includes(name)
                          ? "status waiting"
                          : "status"
                      }
                    >
                      {!settings || settings.missing.includes(name)
                        ? "설정 필요"
                        : "환경변수 설정됨"}
                    </span>
                  </div>
                ))}
                <p className="fine-print">
                  환경변수 확인 상태이며 실제 연결 성공을 보장하지 않아요. 설정
                  방법은 프로젝트의 README에 정리되어 있어요.
                </p>
                <div className="soft-note">
                  <Leaf size={18} />
                  <p>
                    같은 글도 요청할 때마다 새 댓글을 만들고, 생성 한도에 도달하면 멈춰요.
                  </p>
                </div>
              </div>
            </section>
          ) : (
            <div className={tab === "work" ? "workspace-columns" : "history-content"}>
              {tab === "work" && (
                <>
                  <section className="panel input-panel">
                    <div className="section-heading">
                      <div>
                        <span className="step-label">STEP 01</span>
                        <h2>이웃 목록 붙여넣기</h2>
                      </div>
                    </div>
                    <label className="input-caption" htmlFor="neighbors">
                      내 블로그의 댓글 목록을 복사해서 붙여넣어 주세요.
                    </label>
                    <div className="paste-area">
                      <textarea
                        id="neighbors"
                        ref={inputRef}
                        value={input}
                        maxLength={100000}
                        onChange={(e) => setInput(e.target.value)}
                        onPaste={(e) => {
                          const html = e.clipboardData.getData("text/html");
                          if (html) {
                            e.preventDefault();
                            const plain = e.clipboardData.getData("text/plain");
                            const doc = new DOMParser().parseFromString(
                              html,
                              "text/html",
                            );
                            const urls = [
                              ...new Set(
                                Array.from(doc.querySelectorAll("a[href]"))
                                  .map((a) => a.getAttribute("href") || "")
                                  .filter(
                                    (url) =>
                                      blogIdFromUrl(url) &&
                                      !plain.includes(url),
                                  ),
                              ),
                            ];
                            const area = e.currentTarget;
                            setInput(
                              (
                                input.slice(0, area.selectionStart) +
                                plain +
                                (urls.length ? "\n" + urls.join("\n") : "") +
                                input.slice(area.selectionEnd)
                              ).slice(0, 100000),
                            );
                          }
                        }}
                        placeholder={
                          "댓글 작성자의 닉네임과 블로그 링크를 함께 복사해 주세요.\n블로그 주소를 한 줄씩 붙여넣어도 좋아요.\n\nhttps://blog.naver.com/이웃아이디"
                        }
                        disabled={busy}
                      />
                      <div className="paste-bottom">
                        <span>
                          <Clipboard size={14} />
                          붙여넣은 댓글 내용은 서버로 보내지 않아요
                        </span>
                        <button
                          className="secondary compact"
                          onClick={extract}
                          disabled={busy || !input.trim()}
                        >
                          이웃 찾기
                          <ArrowRight size={15} />
                        </button>
                      </div>
                    </div>
                    {ids.length > 0 && (
                      <div className="neighbors">
                        <div className="neighbors-heading">
                          <strong>
                            찾은 이웃 <span>{ids.length}</span>
                          </strong>
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() =>
                              setSelected(
                                selected.length === ids.length ? [] : ids,
                              )
                            }
                          >
                            {selected.length === ids.length
                              ? "전체 해제"
                              : "전체 선택"}
                          </button>
                        </div>
                        <div className="neighbor-chips">
                          {ids.map((id) => (
                            <label
                              key={id}
                              className={
                                selected.includes(id)
                                  ? "neighbor selected"
                                  : "neighbor"
                              }
                            >
                              <input
                                type="checkbox"
                                disabled={busy}
                                checked={selected.includes(id)}
                                onChange={(e) =>
                                  setSelected((old) =>
                                    e.target.checked
                                      ? [...old, id]
                                      : old.filter((x) => x !== id),
                                  )
                                }
                              />
                              {id}
                            </label>
                          ))}
                        </div>
                        {selected.length > 50 && (
                          <p className="fine-print">
                            한 번에 앞의 50명까지 처리해요. 나머지는 다음에
                            선택해 주세요.
                          </p>
                        )}
                      </div>
                    )}
                    <div className="generate-row">
                      <span>
                        <Leaf size={15} />
                        공개된 글의 텍스트만 읽어요
                      </span>
                      <button
                        className="primary"
                        disabled={busy || !selected.length}
                        onClick={() => void generate()}
                      >
                        {busy ? (
                          <LoaderCircle size={17} className="spin" />
                        ) : (
                          <Sparkles size={17} />
                        )}{" "}
                        {busy
                          ? "이웃의 이야기를 읽는 중…"
                          : selected.length
                            ? `${Math.min(selected.length, 50)}명 댓글 추천받기`
                            : "댓글 추천받기"}
                      </button>
                    </div>
                    <details className="prompt-editor">
                      <summary>댓글 프롬프트 수정</summary>
                      <label htmlFor="comment-prompt">원하는 말투와 작성 방식</label>
                      <textarea
                        id="comment-prompt"
                        value={commentPrompt}
                        onChange={(event) => setCommentPrompt(event.target.value)}
                        maxLength={MAX_COMMENT_PROMPT}
                        disabled={busy}
                        rows={6}
                      />
                      <div className="prompt-editor-actions">
                        <span>{commentPrompt.length} / {MAX_COMMENT_PROMPT}</span>
                        <button className="text-button" disabled={busy} onClick={() => setCommentPrompt(DEFAULT_COMMENT_PROMPT)}>기본값으로</button>
                      </div>
                      <p>블로그 아이디 없이 작성해 주세요. 변경 내용은 다음 생성부터 적용돼요.</p>
                    </details>
                    {busy && (
                      <div className="progress-block" role="status">
                        <div>
                          <span>{progress.id} 님의 최신 글 확인 중</span>
                          <span>
                            {progress.current} / {progress.total}
                          </span>
                        </div>
                        <progress
                          max={progress.total}
                          value={progress.current}
                        />
                        <button
                          className="text-button"
                          onClick={() => {
                            cancel.current = true;
                            setNotice("현재 글을 마치면 멈출게요.");
                          }}
                        >
                          현재 글 이후 중단
                        </button>
                      </div>
                    )}
                  </section>
                </>
              )}
              <section className="results-section" aria-label="추천 댓글">
                <div className="section-heading result-heading">
                  <div>
                    <span className="step-label">
                      {tab === "history" ? "MY NOTES" : "STEP 02"}
                    </span>
                    <h2>
                      {tab === "history"
                        ? "보관한 답방 노트"
                        : "추천 댓글"}
                      <span className="count-badge">{visits.length}</span>
                    </h2>
                  </div>
                  <span className="completion-count">
                    <CheckCheck size={17} />
                    {done}개 답방 완료
                  </span>
                </div>
                <div className="result-toolbar">
                  <div className="filters" aria-label="결과 필터">
                    {[
                      ["pending", "미완료"],
                      ["all", "전체"],
                      ["done", "완료"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        className={filter === value ? "selected" : ""}
                        aria-pressed={filter === value}
                        onClick={() => setFilter(value)}
                      >
                        {label}
                        <span>
                          {value === "all"
                            ? visits.length
                            : value === "done"
                              ? done
                              : visits.length - done}
                        </span>
                      </button>
                    ))}
                  </div>
                  <span>내용을 확인하고 나답게 다듬어 주세요</span>
                </div>
                {!shown.length ? (
                  <div className="empty-state">
                    <div className="empty-icon">
                      <BookOpen size={31} />
                      <Heart size={15} />
                    </div>
                    <h3>
                      {visits.length
                        ? "이 목록은 모두 정리됐어요"
                        : "추천 댓글이 여기에 표시돼요"}
                    </h3>
                    <p>
                      {visits.length
                        ? "다른 필터에서 저장한 댓글을 볼 수 있어요."
                        : "왼쪽에서 이웃을 추가하고 추천받기를 눌러 주세요."}
                    </p>
                    {!visits.length && (
                      <button className="text-button" onClick={startDemo}>
                        어떻게 보일지 예시 둘러보기
                        <ArrowRight size={15} />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="visit-list">
                    {shown.map((visit) => (
                      <VisitCard
                        key={`${demo ? "demo" : "real"}:${postKey(visit)}`}
                        visit={visit}
                        demo={demo}
                        onSave={save}
                        notify={setNotice}
                      />
                    ))}
                  </div>
                )}
                {!!failures.length && (
                  <div className="failure-list">
                    <div className="section-heading">
                      <h3>
                        읽지 못한 글 <span>{failures.length}</span>
                      </h3>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() =>
                          void generate(failures.map((x) => x.blogId))
                        }
                      >
                        <RefreshCw size={14} />
                        다시 확인
                      </button>
                    </div>
                    {failures.map((f) => (
                      <div className="failure" key={f.blogId}>
                        <strong>{f.blogId}</strong>
                        <p>{f.error}</p>
                        <a
                          href={`https://blog.naver.com/${f.blogId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          블로그 확인
                          <ExternalLink size={13} />
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </section>
              <p className="workspace-hint">추천 댓글은 수정·복사한 뒤 블로그에서 직접 등록해 주세요.</p>
              {!settings?.authenticated && !demo && (
                <div className="connect-banner">
                  <div>
                    <LockKeyhole size={18} />
                    <span>
                      {settings?.configured
                        ? "비밀번호로 입장하고 오늘의 답방을 시작하세요."
                        : "처음이라면, 연결 설정을 마친 뒤 시작해 주세요."}
                    </span>
                  </div>
                  <button
                    className="text-button"
                    onClick={() => setTab("settings")}
                  >
                    연결 설정
                    <ArrowRight size={15} />
                  </button>
                </div>
              )}
            </div>
          )}
          <footer>
            <span>
              <Berry small />
              딸기씨의 답방 노트
            </span>
            <span>Made for your little connections.</span>
          </footer>
        </main>
      </div>
      {notice && (
        <div className="toast" role="status">
          {notice}
          <button onClick={() => setNotice("")} aria-label="알림 닫기">
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function VisitCard({
  visit,
  demo,
  onSave,
  notify,
}: {
  visit: Visit;
  demo: boolean;
  onSave: (v: Visit) => Promise<void>;
  notify: (s: string) => void;
}) {
  const [draft, setDraft] = useState(visit.comment);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => setDraft(visit.comment), [visit.comment]);
  async function persist(done = visit.done) {
    setSaving(true);
    try {
      await onSave({ ...visit, comment: draft, done });
      notify(done ? "답방 완료로 기록했어요." : "댓글을 저장했어요.");
    } catch (error) {
      notify((error as Error).message);
    } finally {
      setSaving(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify("복사 권한이 없어요. 댓글 내용을 직접 선택해서 복사해 주세요.");
    }
  }
  return (
    <article className={`visit-card ${visit.done ? "is-done" : ""}`}>
      <div className="visit-top">
        <div className="neighbor-avatar">
          {visit.blogId.slice(0, 1).toUpperCase()}
        </div>
        <div>
          <strong>{visit.blogId}</strong>
          <span>
            {demo
              ? "가상 이웃 · 화면 예시"
              : "최신 공개 글 · 텍스트 분석"}
          </span>
        </div>
        <span className={visit.done ? "status" : "status waiting"}>
          {visit.done ? (
            <>
              <Check size={12} />
              답방 완료
            </>
          ) : (
            "답방 전"
          )}
        </span>
      </div>
      <h3>
        {visit.url ? (
          <a href={visit.url} target="_blank" rel="noopener noreferrer">
            {visit.title}
            <ExternalLink size={14} />
          </a>
        ) : (
          visit.title
        )}
      </h3>
      <label className="comment-label" htmlFor={`comment-${postKey(visit)}`}>
        <Sparkles size={13} />
        추천 댓글<span>자유롭게 수정해 보세요</span>
      </label>
      <textarea
        id={`comment-${postKey(visit)}`}
        value={draft}
        maxLength={1000}
        onChange={(e) => setDraft(e.target.value)}
        disabled={saving}
      />
      <div className="card-actions">
        <button
          className="done-button"
          disabled={saving}
          onClick={() => void persist(!visit.done)}
        >
          {saving ? (
            <LoaderCircle className="spin" size={16} />
          ) : (
            <span className={visit.done ? "check-box checked" : "check-box"}>
              {visit.done && <Check size={12} />}
            </span>
          )}
          {visit.done ? "완료 취소" : "답방 완료"}
        </button>
        <div>
          {draft !== visit.comment && (
            <button
              className="text-button"
              disabled={saving}
              onClick={() => void persist()}
            >
              수정 저장
            </button>
          )}
          <button
            className="secondary compact"
            disabled={!draft.trim()}
            onClick={() => void copy()}
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}{" "}
            {copied ? "복사했어요" : "댓글 복사"}
          </button>
          {demo ? (
            <button
              className="primary compact"
              onClick={() =>
                notify(
                  "예시 글이에요. 실제 결과에서는 해당 게시글이 새 탭으로 열려요.",
                )
              }
            >
              블로그 방문
              <ExternalLink size={14} />
            </button>
          ) : (
            <a
              className="primary compact"
              href={visit.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              블로그 방문
              <ExternalLink size={14} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
