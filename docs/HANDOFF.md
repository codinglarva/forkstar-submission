# 포크스타 화면·DB 작업 인수인계

기준 커밋에서 화면과 DB 작업을 시작한다. 범위는 [서비스 기획서](PRODUCT_SPEC.md)와 [개발 아키텍처](ARCHITECTURE.md)를 따른다. 아래 데이터 형식과 경로는 두 세션이 구현할 약속이다.

## 로컬 실행

Node.js 22 이상에서 다음 명령을 실행한다. 기준 빌드에는 환경변수 값이 필요 없다.

```sh
npm ci
npm run build
npm run dev
```

기준 앱에는 스타터 화면과 Supabase 클라이언트가 들어 있다. DB 세션은 쿠키를 쓸 수 있는 Route Handler와 Server Action에서 `src/lib/supabase/server.ts`를 사용하고, 세션 갱신이 필요하면 `src/proxy.ts`를 추가한다.

## 공유 데이터 형식

공유 타입은 [`src/lib/contracts.ts`](../src/lib/contracts.ts)에서 가져온다. API JSON 필드는 camelCase를 쓴다. 목록·식당 ID는 UUID 문자열, `savedAt`은 UTC ISO 8601 문자열이다. 위도와 경도는 숫자다.

| 타입 | 필드와 의미 |
|---|---|
| `PublicCollection` | `id`, `title`, `pins: PublicPin[]`, `canAddPlace`. `canAddPlace`는 현재 로그인 계정이 공개 지도의 소유자일 때만 `true`다. |
| `PlaceSummary` | `placeId`, `name`, `latitude`, `longitude`. |
| `PublicPin` | `PlaceSummary`에 `visitStatus`, `evaluation`, `forkState`와 선택형 `address`, `neighborhood`를 더한다. 주소와 동네는 확인해서 저장한 값만 반환한다. `visitStatus`는 `visited` 또는 `want-to-try`다. |
| `PublicEvaluation` | 실제로 남긴 `stars`는 1~5의 정수이며, `note`는 한 줄 후기 또는 `null`이다. 미방문이거나 별점이 없으면 핀의 `evaluation` 전체를 `null`로 보낸다. |
| `ForkState` | 비회원은 `{ status: "signed-out" }`, 로그인 후 미저장은 `{ status: "not-saved" }`, 저장했으면 `{ status: "saved", savedAt }`을 받는다. |
| `CreateForkRequest` | `collectionId`와 `placeId`만 보낸다. DB 세션은 서버에서 확인한 로그인 계정으로 저장한다. |
| `ForkRecord` | `placeId`, `savedAt`. 원본 식당 ID를 참조하는 개인 저장 기록이다. |
| `SavedSpot` | `ForkRecord`에 `place: PlaceSummary \| null`을 더한다. 저장 후 공개 범위가 바뀌면 기록을 유지하고 볼 수 없는 식당의 상세는 `null`로 반환한다. |

## API와 저장 동작

| 요청 | 성공 응답 | 실패 응답 |
|---|---|---|
| `GET /api/collections/[collectionId]` | `200`과 `PublicCollection` | ID 형식 오류는 `400`, 없거나 비공개인 목록은 `404`. |
| `POST /api/collections/[collectionId]/places` | 새 장소를 추가하면 `201`, 동일한 확인 요청을 반복하면 `200`. 두 경우 모두 `{ placeId }`를 반환한다. | 입력 오류는 `400`, 로그인 필요는 `401`, 소유자가 아니면 `403`, 없거나 비공개인 목록은 `404`. |
| `POST /api/forks` | `CreateForkRequest`를 받아 `200`과 `ForkRecord` 반환 | 입력 오류는 `400`, 로그인 필요는 `401`, 존재하지 않거나 공개 목록에 속하지 않은 핀은 `404`. |
| `GET /api/forks` | `200`과 `SavedSpot[]`. 저장 시각 최신순이며 저장한 곳이 없으면 빈 배열이다. | 로그인 필요는 `401`. |

- 공개 목록은 로그인 없이 조회할 수 있다. 목록 응답에 개인 포크 상태가 포함되므로 목록 응답과 개인 포크 응답의 캐시 정책은 `Cache-Control: private, no-store`로 한다.
- 포크 저장 전에 목록이 공개 상태이고 해당 목록에 식당이 포함되는지 서버에서 확인한다. 행 수준 보안(RLS)으로 공개 장소, 원본 목록 소유자, 본인의 포크 기록에 대한 권한을 적용한다.
- `forks`의 `(user_id, place_id)`에 고유 제약을 둔다. 동일한 요청이 반복되면 기존 기록과 최초 `savedAt`을 반환한다.
- 화면은 저장 성공 응답을 받은 뒤 버튼과 목록을 갱신한다. 저장에 실패하면 재시도할 수 있게 한다.

## 동네 검색과 공개 식당 추가

- 공개 목록의 핀은 저장된 상호, 주소, 동네로 찾을 수 있다. 주소나 동네가 비어 있는 기존 식당은 상호로 계속 검색할 수 있다. 첫 시연의 5곳 표시 제한을 제거해 기존 식당과 새로 추가한 식당을 함께 검색한다.
- 공개 지도의 소유자는 상호, 실제 주소, 위도, 경도를 직접 입력하고 확인 화면에서 최종 저장한다. 동네는 필요한 경우 별도로 입력한다. 네이버 검색 결과의 선택은 임시 핀을 표시하며 직접 등록 폼과 별개로 동작한다.
- 저장 요청에는 `name`, `address`, `latitude`, `longitude`, `confirmed: true`를 보내고, `neighborhood`는 선택적으로 보낸다. 서버와 DB에서 로그인 계정, 공개 목록의 소유권, RLS를 확인한다. 장소와 목록 연결은 같은 트랜잭션에서 저장한다.

## 로그인 후 같은 핀으로 복귀

1. 핀의 기본 주소는 `/collections/<collectionId>?pin=<placeId>`다. 비회원이 포크를 누르면 화면은 DB 세션이 맡는 `/auth/sign-in?collectionId=<collectionId>&placeId=<placeId>`로 이동한다.
2. DB 세션은 인증을 시작할 때 두 ID의 UUID 형식을 확인하고, 짧게 유지되는 `HttpOnly`, `SameSite=Lax` 복귀 쿠키에 두 값만 보관한다. 인증 복귀 주소는 앱의 `/auth/callback`으로 고정한다.
3. `/auth/callback`에서 인증 코드를 세션으로 교환하고 세션 쿠키를 저장한다. 복귀 쿠키의 두 ID를 다시 확인하고 쿠키를 지운 뒤, 검증한 ID로 내부 주소 `/collections/<collectionId>?pin=<placeId>&intent=fork`를 구성한다. 유효한 복귀 대상이 없으면 `/`로 돌아간다.
4. 화면은 복귀 주소에서 해당 핀을 다시 열고 현재 포크 상태를 조회한다. 목록이나 핀이 더 이상 공개되어 있지 않으면 열 수 없음을 표시한다. 핀이 공개 상태이고 미저장이면 저장 버튼을 보여주며, 사용자가 누르면 `POST /api/forks`로 저장한다.

## 세션별 파일 범위

| 담당 | 수정 범위 | 맡는 일 |
|---|---|---|
| 화면 | `src/app/page.tsx`, `src/app/layout.tsx`, `src/app/globals.css`, `src/app/collections/**`, `src/app/saved/**`, `src/components/**` | 공개 지도와 핀 상세, 로그인 안내와 복귀 후 화면, 포크 버튼·내 목록, 한국어·영어 문구. |
| DB | `src/app/api/**`, `src/app/auth/**`, `src/proxy.ts`, `src/lib/supabase/**`, `src/lib/data/**`, `supabase/**` | 스키마·RLS·실제 공개 핀 데이터, 인증 세션·콜백, 목록 조회와 포크 저장 API. |
| 공동 | `src/lib/contracts.ts`, `docs/HANDOFF.md`, 프로젝트 루트 설정 및 의존성 파일 | 공유 타입, 경로 또는 설정에 변경이 필요하면 양쪽이 합의한 뒤 한 세션에서 변경한다. |

## 환경변수 예시

| 이름 | 용도 |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 브라우저 및 세션 기반 클라이언트가 RLS 적용을 받아 접근하는 공개 키. |
| `NEXT_PUBLIC_NAVER_MAP_CLIENT_ID` | 브라우저에서 네이버 지도 SDK를 초기화하는 공개 키 식별자. |
| `FORKSTAR_PUBLIC_COLLECTION_ID` | 첫 화면에서 열 공개 목록의 UUID. 지도 제목과 핀은 이 목록의 저장 데이터에서 불러온다. |
| `NAVER_SEARCH_CLIENT_ID` | 네이버 API HUB 지역 검색 요청의 서버용 클라이언트 ID. |
| `NAVER_SEARCH_CLIENT_SECRET` | 네이버 API HUB 지역 검색 요청의 서버용 비밀 키. |

로컬의 실제 설정은 `.env.local`에 넣고, 배포 시 Vercel에 같은 이름으로 설정한다. 서버 비밀 키는 레포와 브라우저에 넣지 않는다.

## 첫 제출 환경 연결

1. 사용할 Supabase 프로젝트에 레포의 마이그레이션을 적용한다.
2. Supabase에서 Google 공급자를 활성화한다. Google OAuth 설정에 해당 Supabase 프로젝트의 `/auth/v1/callback`을 추가하고, Supabase의 허용 복귀 주소에 앱의 `/auth/callback`을 등록한다.
3. 공개 목록이 아직 없으면 첫 화면에서 효진님 계정으로 로그인한다. 그 계정에 공개 목록과 실제 식당의 이름, 좌표, 방문 상태를 등록하고 목록의 UUID를 `FORKSTAR_PUBLIC_COLLECTION_ID`에 설정한다.
4. 네이버 지도 JavaScript SDK 설정에 실제 배포 도메인을 등록한다. 로컬에서도 SDK를 확인하려면 사용하는 로컬 주소를 함께 등록한다.
5. 배포 주소를 로그아웃 상태로 열어 실제 핀을 선택한다. 다른 계정으로 로그인하고 같은 핀에 돌아와 포크한다. 내 목록을 새로고침한 뒤 식당이 한 번만 표시되는지 확인한다.

## 동네 검색과 공개 식당 추가 운영 반영

1. 운영 DB에 주소·동네 컬럼과 공개 식당 추가 함수를 만드는 마이그레이션을 적용한다. 기존 식당은 주소와 동네가 비어 있어도 조회된다. 기존 핀의 주소를 채울 때는 독립적으로 확인한 값을 사용한다. [마이그레이션](../supabase/migrations/20261210115309_public_collection_place_details.sql)
2. Vercel Production의 `NEXT_PUBLIC_NAVER_MAP_CLIENT_ID`, `FORKSTAR_PUBLIC_COLLECTION_ID` 설정을 확인하고, 외부 검색을 위해 `NAVER_SEARCH_CLIENT_ID`와 `NAVER_SEARCH_CLIENT_SECRET`를 서버 환경변수로 등록한다.
3. 새 코드를 배포한다. 운영 주소에서 비회원 공개 조회, 이름·동네 검색, 소유자 추가, 다른 계정 추가 거부, 기존 포크를 확인한다.
