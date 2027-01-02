# AI 상담 서버

홈페이지의 상담창이 보낸 질문을 받아 Claude Haiku 5.5에 물어보고 추천을 돌려줍니다. Cloudflare Worker로 실행합니다.

## 켜는 순서

1. Claude Console에서 크레딧을 충전하고 API 키를 만듭니다. 자동 충전을 꺼 두면 충전한 금액까지만 쓰입니다.
2. Cloudflare의 Workers & Pages에서 이 저장소를 연결합니다. 이름은 `koreapacking-ai`, 루트 디렉터리는 `ai-worker`입니다.
3. 만들어진 Worker의 설정에서 비밀(Secret) `ANTHROPIC_API_KEY`에 키를 넣습니다.
4. Worker 주소를 저장소 맨 위 `settings.js`의 `AI_URL`에 적습니다.

API 키는 이 저장소의 어떤 파일에도 적지 마세요.

## 지켜 주는 것

- koreapacking.com에서 온 질문만 받습니다.
- 한 사람이 1분에 8번, 모두 합쳐 1분에 60번 정도로 막습니다(Cloudflare 기준이라 어림값입니다).
- 답을 받지 못하면 홈페이지가 기본 추천으로 안내합니다.

품목이 바뀌면 `src/prompt.js`와 `index.html`의 `PROMPT`를 함께 고칩니다. 시험은 `npm install` 뒤 `npm test`로 합니다.
