# 🍓 딸기씨의 답방 노트

네이버 댓글 목록에서 이웃을 찾고, 최신 공개 글에 어울리는 댓글을 추천하는 개인용 웹입니다. 댓글은 직접 확인·수정·복사해서 등록합니다.

## 기술과 구성

- Next.js 16 App Router · React 19 · TypeScript · 직접 작성한 CSS · Lucide 아이콘
- 서버 전용 Vercel AI Gateway Chat Completions API
- Supabase Postgres: 추천 결과, 수정한 댓글, 글별 완료 기록, 원자적 생성 한도와 중복 잠금
- 비밀번호 입장, 서명된 HttpOnly 쿠키(7일), 동일 출처 검사, 영속적인 입장 시도 제한
- 기본 한도: 한국 시간 하루 100회 / 월 1,000회. 실패한 AI 시도도 한도에 포함

## 로컬 실행

Node.js 22 이상이 필요합니다.

```powershell
cd C:\Make_Web\berry-visit
npm ci
Copy-Item .env.example .env.local
npm run dev
```

http://localhost:3000 을 엽니다. 환경변수가 없어도 입력 UI와 **예시 둘러보기**는 사용할 수 있습니다. 예시는 가상의 글이며 실제 AI 호출·DB 저장·게시글 방문을 하지 않습니다. 실사용에는 아래 설정이 모두 필요합니다.

## 실제 생성 연결

1. Supabase 프로젝트 SQL Editor에서 `supabase/schema.sql`을 실행합니다. 기존 프로젝트를 사용해도 `berry_` 접두사의 별도 테이블을 쓰며 기존 테이블을 변경하지 않습니다.
2. `.env.local`에 `SUPABASE_URL`과 서버용 `SUPABASE_SECRET_KEY`를 넣습니다. `sb_secret_…` 키 또는 service_role 키를 사용합니다. anon/publishable 키는 사용할 수 없습니다.
3. Vercel AI Gateway에서 API 키를 만들어 `AI_GATEWAY_API_KEY`에 넣습니다.
4. `APP_PASSWORD`는 16자 이상, `SESSION_SECRET`는 32자 이상의 서로 다른 무작위 값으로 설정합니다. 생성 예: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
5. 필요하면 `OWNER_BLOG_ID`, `DAILY_GENERATION_LIMIT`, `MONTHLY_GENERATION_LIMIT`를 수정한 뒤 서버를 다시 시작합니다. 생성 한도 0은 신규 AI 생성을 중단합니다.
6. 사이트의 **연결 설정 → 입장하기**에서 비밀번호를 입력합니다. 연결 상태 표시는 환경변수의 존재 여부이며 실제 DB/API 유효성 검사는 요청할 때 이루어집니다.

키는 브라우저로 전달되지 않습니다. 모든 환경변수는 `NEXT_PUBLIC_` 접두사 없이 서버에만 둡니다. DB 연결이 없거나 한도 확인에 실패하면 생성과 입장을 중단합니다.

## Git → Vercel 배포

이 폴더를 독립 저장소로 사용합니다. `.env.local`, 빌드 결과, 스크린샷은 Git에서 제외합니다.

```powershell
git add .
git commit -m "Build personal blog return-visit assistant"
git remote add origin https://github.com/YOUR_ACCOUNT/berry-visit.git
git push -u origin main
```

1. GitHub에 빈 비공개 저장소를 만들고 위 주소를 실제 저장소로 교체합니다.
2. Vercel → Add New Project → 해당 Git 저장소 Import.
3. Framework Preset **Next.js**, Root Directory는 이 저장소의 루트, Node.js 22 이상. Build Command는 `npm run build`.
4. `.env.example`의 값을 Vercel 환경변수에 등록합니다. Production과 필요한 Preview 환경을 구분합니다. Preview는 별도 DB/키 또는 생성 한도 0을 권장합니다.
5. Deploy 후 비밀번호 입장 → 이웃 한 명 → 실제 생성 → 수정 저장 → 새로고침 → 완료 기록 보존을 확인합니다.
6. 이후 `main`에 push하면 Vercel이 자동 배포합니다. 실제 GitHub 원격 생성·push·Vercel 배포는 이 프로젝트 생성 작업에서 실행하지 않았습니다.

## 동작과 제한

- 붙여넣기의 `text/html`에서 링크를 읽고, 일반 텍스트에 포함된 PC·모바일 네이버 블로그 URL도 처리합니다. 닉네임만 복사되면 주소/ID를 직접 추가합니다. 서버에는 선택한 ID 하나씩만 보냅니다.
- 최신 글 목록과 RSS를 비교합니다. 목록 접근 실패나 최신 글 불일치 시 오래된 RSS로 대신 추천하지 않습니다. 목록의 글 ID를 기준으로 PC 본문을 가져옵니다. RSS가 없어도 글 목록과 본문이 정상이라면 처리합니다.
- 네이버의 비공식 공개 페이지 구조에 의존합니다. 구조 변경·봇 차단·Vercel IP 제한으로 수집에 실패할 수 있습니다. 우회하거나 비공개 글을 읽지 않습니다.
- 공유 글은 보수적으로 생략합니다. 사진은 분석하지 않습니다. 100자 미만 본문은 생략하고 최대 14,000자만 AI에 전달합니다. 본문 속 명령문은 인용 데이터로 다루도록 지시합니다.
- 이웃 ID + 글 번호로 저장하고 이미 생성한 글은 AI를 다시 호출하지 않습니다. 본문 수정은 자동 재분석하지 않습니다. 새 글은 별도 기록입니다. 최근 500개 기록을 표시합니다.
- 수정은 **수정 저장** 또는 **답방 완료**를 눌러야 서버에 보관됩니다. 복사는 현재 입력 내용을 복사하지만 완료 처리하지 않습니다.
- 한 번에 50명, 순차 처리입니다. 중단은 현재 요청을 마친 뒤 적용됩니다. 탭을 닫으면 이후 이웃은 처리되지 않으며 이미 저장한 결과는 유지됩니다.
- 전용 비밀번호 하나를 쓰는 1인 도구입니다. 다중 사용자 격리·계정 관리·예약 실행·댓글 자동 등록은 포함하지 않습니다.
- Google Fonts가 차단되면 시스템 글꼴을 사용합니다. 외부 사진·추적 스크립트는 사용하지 않습니다.

## 비용

Vercel 호스팅과 AI Gateway 사용료는 별개입니다. [AI Gateway 공식 요금](https://vercel.com/docs/ai-gateway/pricing)과 팀의 잔액·구매 이력을 확인하세요. 월 0원을 보장하지 않습니다. 모델은 기본 `google/gemini-2.5-flash-lite`이며 자동으로 다른 모델로 전환하지 않습니다. [공식 API 문서](https://vercel.com/docs/ai-gateway/sdks-and-apis/openai-chat-completions)를 기준으로 연동했습니다.

앱은 횟수·입력 길이·출력 토큰을 제한합니다. 금액/무료 크레딧 잔액 자체를 추적하는 기능은 없습니다. Gateway 계정의 자동 충전/예산 설정은 별도로 확인해야 합니다. 결제 부족 응답에는 재시도나 자동 결제를 하지 않습니다.

## 검증

```powershell
npm run typecheck
npm test
npm run build
# 별도 터미널에서 npm run dev 실행 후:
npx playwright install chromium
npm run test:ui
# 공개 글 수집만 확인, AI 과금 없음:
npm run check:naver
```

`test-results/`에 PC·모바일 스크린샷을 저장합니다. 실제 API와 DB를 연결한 검증 여부는 `wiki/verification.md`를 확인하세요.


### 프롬프트 편집 및 매번 새 댓글 생성
왼쪽 아래 프롬프트 편집란에서 이번 화면의 생성 지침을 수정할 수 있습니다. 새로고침하면 기본값으로 돌아갑니다. 요청 대상과 내 블로그의 아이디는 AI에 보내는 지침·제목·본문·이전 댓글에서 치환합니다.
기록은 유지하지만 생성 요청에는 저장된 결과를 재사용하지 않습니다. 같은 글의 성공한 새 결과는 기존 기록을 갱신하며, 생성 실패 시 기존 기록을 보존합니다.
기존 설치를 업데이트할 때 Supabase SQL Editor에서 `supabase/migrations/20261214_fresh_comments.sql`을 적용합니다. 현재 운영 프로젝트에는 2026-12-14 적용했습니다.
