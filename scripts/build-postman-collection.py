# -*- coding: utf-8 -*-
"""
Builds docs/postman/outline-public-api.postman_collection.json from
public/openapi.json — Direction C, Task 7 (docs/growth-directions.md):
"Write the OpenAPI spec first and generate from it ... use [the
postman-api-docs skill] so the published docs and the collection can't
drift apart." Every request/response JSON body embedded below is read
straight out of the spec file, not retyped, for exactly that reason.

Run: python3 scripts/build-postman-collection.py
Also copies the result to public/outline-public-api.postman_collection.json
so app/docs/api/page.tsx's "Download Postman collection" link can serve it
statically, the same way public/openapi.json is served.
"""
import json
import shutil

REPO = r"C:\Users\Admin\Videos\me\chat"
SPEC_PATH = REPO + r"\public\openapi.json"
OUT_PATH = REPO + r"\docs\postman\outline-public-api.postman_collection.json"
PUBLIC_COPY_PATH = REPO + r"\public\outline-public-api.postman_collection.json"

with open(SPEC_PATH, "r", encoding="utf-8") as f:
    spec = json.load(f)


def resolve(value):
    if isinstance(value, dict) and "$ref" in value:
        parts = value["$ref"].split("/")[1:]  # drop leading "#"
        node = spec
        for p in parts:
            node = node[p]
        return node
    return value


def op(path, method):
    return spec["paths"][path][method]


def response_of(path, method, status):
    return resolve(op(path, method)["responses"][status])


def example_of(response, media="application/json", label=None):
    content = response.get("content", {}).get(media, {})
    if "example" in content:
        return content["example"]
    if "examples" in content:
        if label:
            return content["examples"][label]["value"]
        # first one
        return next(iter(content["examples"].values()))["value"]
    return None


def j(value):
    return json.dumps(value, ensure_ascii=False, indent=2)


outlines_op = op("/v1/outlines", "post")
articles_op = op("/v1/articles", "post")
jobs_op = op("/v1/jobs/{id}", "get")

outline_request_example = outlines_op["requestBody"]["content"]["application/json"]["example"]
outline_200 = response_of("/v1/outlines", "post", "200")
outline_200_example = example_of(outline_200)
outline_400 = response_of("/v1/outlines", "post", "400")
outline_400_invalid_request = example_of(outline_400, label="invalid_request")
outline_400_invalid_idem = example_of(outline_400, label="invalid_idempotency_key")
outline_401_example = example_of(response_of("/v1/outlines", "post", "401"))
outline_409_example = example_of(response_of("/v1/outlines", "post", "409"))
outline_422_example = example_of(response_of("/v1/outlines", "post", "422"))
outline_429_example = example_of(response_of("/v1/outlines", "post", "429"))
outline_502_example = response_of("/v1/outlines", "post", "502")["content"]["application/json"]["example"]
outline_503_example = example_of(response_of("/v1/outlines", "post", "503"))

articles_request_example = articles_op["requestBody"]["content"]["application/json"]["example"]
articles_202 = response_of("/v1/articles", "post", "202")
articles_202_example = example_of(articles_202)
articles_400 = response_of("/v1/articles", "post", "400")
articles_400_invalid_request = example_of(articles_400, label="invalid_request")
articles_400_invalid_idem = example_of(articles_400, label="invalid_idempotency_key")
articles_401_example = example_of(response_of("/v1/articles", "post", "401"))
articles_409_example = example_of(response_of("/v1/articles", "post", "409"))
articles_422_example = example_of(response_of("/v1/articles", "post", "422"))
articles_429_example = example_of(response_of("/v1/articles", "post", "429"))
articles_502_example = response_of("/v1/articles", "post", "502")["content"]["application/json"]["example"]
articles_503_example = example_of(response_of("/v1/articles", "post", "503"))

jobs_200 = response_of("/v1/jobs/{id}", "get", "200")
jobs_200_processing = example_of(jobs_200, label="processing")
jobs_200_completed = example_of(jobs_200, label="completed")
jobs_200_failed = example_of(jobs_200, label="failed")
jobs_401_example = example_of(response_of("/v1/jobs/{id}", "get", "401"))
jobs_404_example = response_of("/v1/jobs/{id}", "get", "404")["content"]["application/json"]["example"]

AUTH_HEADER_ROW = (
    "| Header | Giá trị / Value | Mô tả / Description |\n"
    "| --- | --- | --- |\n"
    "| `Authorization` | `Bearer {{apiKey}}` | Bắt buộc — API key dạng `blw_live_...`, tạo trong "
    "panel API Keys của app. / Required — a `blw_live_...` API key, created from the app's API Keys panel. |"
)

RATE_LIMIT_NOTE = (
    "> **VI:** Mọi response (thành công hoặc lỗi) đều có header `X-RateLimit-Limit`, "
    "`X-RateLimit-Remaining`, `X-RateLimit-Reset` (epoch ms) cho quota riêng của API key này — "
    "tách biệt với quota UI của phiên đăng nhập trình duyệt.\n"
    ">\n"
    "> **EN:** Every response, success or error, carries `X-RateLimit-Limit`, `X-RateLimit-Remaining`, "
    "and `X-RateLimit-Reset` (epoch ms) for this key's own quota — separate from any UI quota a "
    "signed-in browser session uses."
)

IDEMPOTENCY_HEADER_ROW = (
    "| `Idempotency-Key` | Chuỗi bất kỳ, tối đa 200 ký tự (khuyến nghị dùng UUID). Không bắt buộc — "
    "bỏ qua nếu không cần bảo vệ retry. / Any string up to 200 characters (a UUID is a reasonable "
    "default). Optional — omit it and every request is treated independently. |"
)


def error_response_block(status_text, code, status_num, example):
    return (
        f"#### ❌ Lỗi — `{code}` / Failure — `{code}`\n\n"
        f"**HTTP Status:** `{status_num} {status_text}`\n\n"
        "```json\n" + j(example) + "\n```"
    )


# ---------------------------------------------------------------------------
# 1. POST /v1/outlines
# ---------------------------------------------------------------------------

outlines_description = f"""## Tạo dàn ý bài viết / Generate an article outline

**VI:** Sinh dàn ý (outline) cho một bài viết — endpoint đồng bộ, trả kết quả trực tiếp trong response vì việc tạo dàn ý đủ nhanh và rẻ để không cần hàng đợi (khác với `POST /v1/articles`, có thể mất 30-60s).

**EN:** Generates an article outline synchronously — cheap and fast enough to return directly in the response, unlike article generation below, which can take 30-60s and needs the job queue.

---

### 🔗 Endpoint

```
POST {{{{baseUrl}}}}/v1/outlines
```

---

### 🔐 Xác thực / Authentication

{AUTH_HEADER_ROW}

{RATE_LIMIT_NOTE}

---

### 🔎 Headers

| Header | Bắt buộc | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
{IDEMPOTENCY_HEADER_ROW.replace("| `Idempotency-Key` |", "| `Idempotency-Key` | Không |")}

> **VI:** Gửi lại request với cùng `Idempotency-Key` **và cùng body** sẽ trả về đúng response gốc thay vì gọi model lần nữa — xem mục ⚠️ Mã lỗi bên dưới (`idempotency_key_reused`, `request_in_progress`) cho các trường hợp biên.
>
> **EN:** Retrying with the same `Idempotency-Key` **and the same body** replays the original response instead of calling the model again — see ⚠️ Error codes below (`idempotency_key_reused`, `request_in_progress`) for the edge cases.

---

### 📥 Request Body

```json
{j(outline_request_example)}
```

| Field | Bắt buộc | Type | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- | --- |
| `topic` | Có | string (3-200 ký tự) | Chủ đề bài viết | The article's topic |
| `audience` | Không | string (≤120 ký tự) | Đối tượng độc giả | Target audience |
| `tone` | Không | enum | `professional` \\| `conversational` \\| `technical` \\| `persuasive` \\| `storytelling` — mặc định `professional` | Same enum — defaults to `professional` |
| `length` | Không | enum | `short` (500-700 từ) \\| `medium` (900-1200) \\| `long` (1400-1800) — mặc định `medium` | Same enum, same word targets — defaults to `medium` |
| `language` | Không | enum | `vi` \\| `en` — mặc định `en` | `vi` \\| `en` — defaults to `en` |
| `keywords` | Không | string[] (≤10, mỗi từ ≤40 ký tự) | Từ khoá SEO | SEO keywords |
| `brandVoice` | Không | object \\| null | Hồ sơ giọng văn thương hiệu (có thể bỏ qua) | Structured brand-voice profile — omit for the default house voice |

---

### 📤 Response

#### ✅ Thành công / Success

**HTTP Status:** `200 OK`

```json
{j(outline_200_example)}
```

| Field | Type | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
| `outline.title` | string | Tiêu đề bài viết cụ thể, không chung chung | A specific, non-generic article title |
| `outline.angle` | string | Một câu nêu luận điểm/lời hứa của bài viết | One sentence stating the article's argument or promise |
| `outline.sections` | array | 4-7 mục, mỗi mục có `heading` và `keyPoints` (2-4 ý) | 4-7 sections, each with a `heading` and 2-4 `keyPoints` |

---

{error_response_block("Bad Request", "invalid_request", 400, outline_400_invalid_request)}

---

{error_response_block("Bad Request", "invalid_idempotency_key", 400, outline_400_invalid_idem)}

---

{error_response_block("Unauthorized", "unauthorized", 401, outline_401_example)}

---

{error_response_block("Conflict", "request_in_progress", 409, outline_409_example)}

---

{error_response_block("Unprocessable Entity", "idempotency_key_reused", 422, outline_422_example)}

---

{error_response_block("Too Many Requests", "rate_limited", 429, outline_429_example)}

---

{error_response_block("Bad Gateway", "generation_failed", 502, outline_502_example)}

---

{error_response_block("Service Unavailable", "generation_disabled", 503, outline_503_example)}

---

### ⚠️ Mã lỗi nghiệp vụ / Business error codes

| Code | HTTP | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
| `invalid_request` | 400 | Body không đúng định dạng — xem `error.issues` | Request body doesn't match the expected shape — see `error.issues` |
| `invalid_idempotency_key` | 400 | `Idempotency-Key` dài quá 200 ký tự | `Idempotency-Key` exceeds 200 characters |
| `unauthorized` | 401 | Thiếu, sai định dạng, hoặc key không hợp lệ/đã thu hồi | Missing, malformed, or invalid/revoked bearer key |
| `request_in_progress` | 409 | Một request khác đang xử lý cùng `Idempotency-Key` — thử lại sau | A concurrent request with the same `Idempotency-Key` hasn't finished — retry shortly |
| `idempotency_key_reused` | 422 | `Idempotency-Key` đã dùng cho một body khác | This `Idempotency-Key` was already used with a different request body |
| `rate_limited` | 429 | Đã hết quota ngày của API key | This key's daily quota is exhausted |
| `generation_failed` | 502 | Model không tạo được outline — thử lại | The model failed to produce an outline — try again |
| `generation_disabled` | 503 | Deployment chưa cấu hình model provider | This deployment has no model provider configured |
"""

outlines_item = {
    "name": "Tạo dàn ý bài viết — Generate outline",
    "request": {
        "method": "POST",
        "header": [
            {"key": "Content-Type", "value": "application/json", "type": "text"},
            {"key": "Idempotency-Key", "value": "", "type": "text", "disabled": True,
             "description": "Optional. Any string up to 200 characters — see the request description."},
        ],
        "body": {
            "mode": "raw",
            "raw": j(outline_request_example),
            "options": {"raw": {"language": "json"}},
        },
        "url": {
            "raw": "{{baseUrl}}/v1/outlines",
            "host": ["{{baseUrl}}"],
            "path": ["v1", "outlines"],
        },
        "description": outlines_description,
    },
    "response": [
        {
            "name": "Thành công — Outline",
            "originalRequest": {
                "method": "POST",
                "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
                "body": {"mode": "raw", "raw": j(outline_request_example), "options": {"raw": {"language": "json"}}},
                "url": {"raw": "{{baseUrl}}/v1/outlines", "host": ["{{baseUrl}}"], "path": ["v1", "outlines"]},
            },
            "status": "OK", "code": 200, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(outline_200_example),
        },
        {
            "name": "Lỗi — Body không hợp lệ (invalid_request)",
            "originalRequest": {
                "method": "POST",
                "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
                "body": {"mode": "raw", "raw": "{}", "options": {"raw": {"language": "json"}}},
                "url": {"raw": "{{baseUrl}}/v1/outlines", "host": ["{{baseUrl}}"], "path": ["v1", "outlines"]},
            },
            "status": "Bad Request", "code": 400, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(outline_400_invalid_request),
        },
        {
            "name": "Lỗi — Chưa xác thực (unauthorized)",
            "originalRequest": {
                "method": "POST", "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
                "body": {"mode": "raw", "raw": j(outline_request_example), "options": {"raw": {"language": "json"}}},
                "url": {"raw": "{{baseUrl}}/v1/outlines", "host": ["{{baseUrl}}"], "path": ["v1", "outlines"]},
            },
            "status": "Unauthorized", "code": 401, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(outline_401_example),
        },
        {
            "name": "Lỗi — Vượt giới hạn (rate_limited)",
            "originalRequest": {
                "method": "POST", "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
                "body": {"mode": "raw", "raw": j(outline_request_example), "options": {"raw": {"language": "json"}}},
                "url": {"raw": "{{baseUrl}}/v1/outlines", "host": ["{{baseUrl}}"], "path": ["v1", "outlines"]},
            },
            "status": "Too Many Requests", "code": 429, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(outline_429_example),
        },
    ],
}

print("outlines item built, description length:", len(outlines_description))

# ---------------------------------------------------------------------------
# 2. POST /v1/articles — queued (default) and SSE (?stream) as two items
# ---------------------------------------------------------------------------

sse_response_desc = response_of("/v1/articles", "post", "200")["description"]
sse_frame_example = sse_response_desc.split("```")[1].strip("\n")

articles_common_intro = """**VI:** Một bài viết mất 30-60s để sinh — quá lâu cho một response đồng bộ thông thường, và vượt giới hạn 60s của Vercel Hobby ở một số gói. Có 2 cách lấy kết quả, chọn qua query parameter `stream`:

- **Xếp hàng (mặc định)** — trả `202` kèm `job_id` ngay lập tức. Poll `GET /v1/jobs/{{id}}`, hoặc truyền `callback_url` để được gọi webhook khi xong thay vì poll. Hỗ trợ `Idempotency-Key`.
- **`?stream`** — giữ kết nối mở, trả bài viết dạng `text/event-stream`. Không dùng cùng `callback_url`. **Không** hỗ trợ `Idempotency-Key`.

**EN:** An article takes 30-60s to generate — too slow for a plain synchronous response, and past Vercel Hobby's 60s function cap on some plans. Two ways to get the result, chosen by the `stream` query parameter:

- **Queued (default)** — returns `202` with a `job_id` immediately. Poll `GET /v1/jobs/{{id}}`, or supply `callback_url` to get pushed the result instead of polling. Supports `Idempotency-Key`.
- **`?stream`** — holds the connection open and returns the article as `text/event-stream`. Mutually exclusive with `callback_url`. Does **not** support `Idempotency-Key`."""

articles_error_table = """### ⚠️ Mã lỗi nghiệp vụ / Business error codes

| Code | HTTP | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
| `invalid_request` | 400 | Body không đúng định dạng, hoặc dùng `callback_url` cùng `?stream` | Request body doesn't match the expected shape, or `callback_url` was combined with `?stream` |
| `invalid_idempotency_key` | 400 | `Idempotency-Key` dài quá 200 ký tự | `Idempotency-Key` exceeds 200 characters |
| `unauthorized` | 401 | Thiếu, sai định dạng, hoặc key không hợp lệ/đã thu hồi | Missing, malformed, or invalid/revoked bearer key |
| `request_in_progress` | 409 | Một request khác đang xử lý cùng `Idempotency-Key` — thử lại sau | A concurrent request with the same `Idempotency-Key` hasn't finished — retry shortly |
| `idempotency_key_reused` | 422 | `Idempotency-Key` đã dùng cho một body khác | This `Idempotency-Key` was already used with a different request body |
| `rate_limited` | 429 | Đã hết quota ngày của API key | This key's daily quota is exhausted |
| `queue_failed` | 502 | Không xếp hàng được job — lỗi tạm thời, có thể thử lại | The job could not be queued — a transient failure, safe to retry |
| `generation_failed` | 502 | Model không tạo được bài viết | The model failed to produce an article |
| `generation_incomplete` | 200 (SSE) | Chỉ ở luồng SSE, dạng frame `error`: model dừng trước khi hoàn tất | SSE only, as an `error` frame, not an HTTP status: the model stopped before finishing |
| `generation_disabled` | 503 | Deployment chưa cấu hình model provider | This deployment has no model provider configured |
| `queue_unavailable` | 503 | Deployment thiếu cấu hình hàng đợi (`QSTASH_TOKEN`) | This deployment is missing its job-queue configuration (`QSTASH_TOKEN`) |"""

articles_queued_description = f"""## Xếp hàng bài viết / Queue an article

{articles_common_intro}

Item này gọi ở **chế độ mặc định** (không `?stream`) — xem item "Stream bài viết — Stream article (SSE)" cho chế độ còn lại.

---

### 🔗 Endpoint

```
POST {{{{baseUrl}}}}/v1/articles
```

---

### 🔐 Xác thực / Authentication

{AUTH_HEADER_ROW}

{RATE_LIMIT_NOTE}

---

### 🔎 Headers

| Header | Bắt buộc | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
{IDEMPOTENCY_HEADER_ROW.replace("| `Idempotency-Key` |", "| `Idempotency-Key` | Không |")}

> **VI:** Retry với cùng `Idempotency-Key` và cùng body trả về đúng `job_id` gốc — không tạo job thứ hai.
>
> **EN:** A retry with the same `Idempotency-Key` and body returns the *original* `job_id` — no second job is queued.

---

### 📥 Request Body

```json
{j(articles_request_example)}
```

| Field | Bắt buộc | Type | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- | --- |
| `brief` | Có | object | Giống body của `POST /v1/outlines` | Same shape as `POST /v1/outlines`'s body |
| `outline` | Có | object | Outline đã duyệt — lấy từ `POST /v1/outlines`, hoặc tự dựng | An approved outline — from `POST /v1/outlines`, or built by the caller |
| `callback_url` | Không | string (URI, ≤500 ký tự) | Webhook nhận kết quả khi job xong, thay vì poll. Phải là địa chỉ public — bị từ chối nếu trỏ vào private/loopback. Không dùng cùng `?stream`. | Webhook the finished job is POSTed to. Must resolve to a public address — rejected if it points at a private/loopback range. Not accepted together with `?stream`. |

---

### 📤 Response

#### ✅ Thành công — Đã xếp hàng / Success — Queued

**HTTP Status:** `202 Accepted`

```json
{j(articles_202_example)}
```

| Field | Type | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
| `job_id` | string (uuid) | Id để poll `GET /v1/jobs/{{id}}` | The id to poll via `GET /v1/jobs/{{id}}` |
| `status` | string | Luôn là `"queued"` ở bước này | Always `"queued"` at this point |

---

{error_response_block("Bad Request", "invalid_request", 400, articles_400_invalid_request)}

---

{error_response_block("Bad Request", "invalid_idempotency_key", 400, articles_400_invalid_idem)}

---

{error_response_block("Unauthorized", "unauthorized", 401, articles_401_example)}

---

{error_response_block("Conflict", "request_in_progress", 409, articles_409_example)}

---

{error_response_block("Unprocessable Entity", "idempotency_key_reused", 422, articles_422_example)}

---

{error_response_block("Too Many Requests", "rate_limited", 429, articles_429_example)}

---

{error_response_block("Bad Gateway", "queue_failed", 502, articles_502_example)}

---

{error_response_block("Service Unavailable", "generation_disabled", 503, articles_503_example)}

---

{articles_error_table}
"""

articles_stream_description = f"""## Stream bài viết (SSE) / Stream an article (SSE)

{articles_common_intro}

Item này gọi ở **chế độ `?stream`** — giữ kết nối mở tới khi bài viết xong. Postman hiển thị response text/event-stream dưới dạng văn bản thô; đây là nội dung thực tế của các frame.

**VI:** Ba loại event, theo thứ tự: không hoặc nhiều frame `chunk` khi có văn bản mới, sau đó **đúng một** trong hai: `done` hoặc `error` — không bao giờ cả hai, không bao giờ không có.

**EN:** Three event types, in order: zero or more `chunk` frames as text arrives, then **exactly one** of `done` or `error` — never both, never neither.

---

### 🔗 Endpoint

```
POST {{{{baseUrl}}}}/v1/articles?stream
```

---

### 🔐 Xác thực / Authentication

{AUTH_HEADER_ROW}

{RATE_LIMIT_NOTE}

---

### 📥 Request Body

Giống hệt chế độ xếp hàng, **trừ** `callback_url` (không dùng cùng `?stream` — trả `400 invalid_request` nếu gửi cả hai).

Same body as the queued mode, **except** `callback_url` (not accepted with `?stream` — `400 invalid_request` if both are sent).

```json
{j({k: v for k, v in articles_request_example.items() if k != "callback_url"})}
```

---

### 📤 Response

#### ✅ Thành công — SSE frames / Success — SSE frames

**HTTP Status:** `200 OK` · **Content-Type:** `text/event-stream`

```
{sse_frame_example}
```

Frame `error` (thay cho `done` nếu model dừng giữa chừng) dùng cùng dạng `{{ error: {{ code, message }} }}` như mọi lỗi khác trên API này — `code` thường là `generation_incomplete` (dừng trước khi hoàn tất) hoặc `generation_failed` (thất bại hẳn).

An `error` frame (in place of `done`, if the model stops before finishing) uses the same `{{ error: {{ code, message }} }}` shape every other error on this API uses — `code` is usually `generation_incomplete` (stopped before finishing) or `generation_failed` (failed outright).

---

{error_response_block("Bad Request", "invalid_request", 400, articles_400_invalid_request)}

---

{error_response_block("Unauthorized", "unauthorized", 401, articles_401_example)}

---

{error_response_block("Too Many Requests", "rate_limited", 429, articles_429_example)}

---

{error_response_block("Service Unavailable", "generation_disabled", 503, articles_503_example)}

---

{articles_error_table}
"""

articles_queued_item = {
    "name": "Xếp hàng bài viết — Queue article",
    "request": {
        "method": "POST",
        "header": [
            {"key": "Content-Type", "value": "application/json", "type": "text"},
            {"key": "Idempotency-Key", "value": "", "type": "text", "disabled": True,
             "description": "Optional. Any string up to 200 characters — see the request description."},
        ],
        "body": {"mode": "raw", "raw": j(articles_request_example), "options": {"raw": {"language": "json"}}},
        "url": {"raw": "{{baseUrl}}/v1/articles", "host": ["{{baseUrl}}"], "path": ["v1", "articles"]},
        "description": articles_queued_description,
    },
    "response": [
        {
            "name": "Thành công — Đã xếp hàng (202)",
            "originalRequest": {
                "method": "POST", "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
                "body": {"mode": "raw", "raw": j(articles_request_example), "options": {"raw": {"language": "json"}}},
                "url": {"raw": "{{baseUrl}}/v1/articles", "host": ["{{baseUrl}}"], "path": ["v1", "articles"]},
            },
            "status": "Accepted", "code": 202, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(articles_202_example),
        },
        {
            "name": "Lỗi — Chưa xác thực (unauthorized)",
            "originalRequest": {
                "method": "POST", "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
                "body": {"mode": "raw", "raw": j(articles_request_example), "options": {"raw": {"language": "json"}}},
                "url": {"raw": "{{baseUrl}}/v1/articles", "host": ["{{baseUrl}}"], "path": ["v1", "articles"]},
            },
            "status": "Unauthorized", "code": 401, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(articles_401_example),
        },
    ],
}

articles_stream_item = {
    "name": "Stream bài viết (SSE) — Stream article (SSE)",
    "request": {
        "method": "POST",
        "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
        "body": {
            "mode": "raw",
            "raw": j({k: v for k, v in articles_request_example.items() if k != "callback_url"}),
            "options": {"raw": {"language": "json"}},
        },
        "url": {
            "raw": "{{baseUrl}}/v1/articles?stream",
            "host": ["{{baseUrl}}"],
            "path": ["v1", "articles"],
            "query": [{"key": "stream", "value": None}],
        },
        "description": articles_stream_description,
    },
    "response": [],
}

print("articles items built")

# ---------------------------------------------------------------------------
# 3. GET /v1/jobs/{id}
# ---------------------------------------------------------------------------

jobs_description = f"""## Lấy trạng thái job / Get a queued article job

**VI:** Trả trạng thái hiện tại của job đã xếp hàng qua `POST /v1/articles`. Chỉ chủ sở hữu key mới xem được — job của user khác trả `404` (không phải `403`, để không lộ sự tồn tại của job).

**EN:** Returns the current state of a job queued via `POST /v1/articles`. Scoped to the calling key's owning user — a different user's job returns `404`, not `403`, so existence isn't leaked.

---

### 🔗 Endpoint

```
GET {{{{baseUrl}}}}/v1/jobs/:id
```

---

### 🔐 Xác thực / Authentication

{AUTH_HEADER_ROW}

{RATE_LIMIT_NOTE}

---

### 📌 Path Variable / Biến đường dẫn

| Tên / Name | Giá trị hợp lệ / Accepted Values | Mô tả / Description |
| --- | --- | --- |
| `id` | uuid | `job_id` trả về từ `POST /v1/articles` / The `job_id` returned by `POST /v1/articles` |

---

### ⚙️ Hành vi mong đợi / Expected Behavior

- **VI:** `result`/`error` chỉ xuất hiện khi có giá trị thật (không trả `null`) trong lúc job còn `queued`/`processing` — client kiểm tra `if (body.result)` mà không cần kiểm tra `status` trước.
- **EN:** `result`/`error` are omitted entirely (not sent as `null`) while the job is still `queued`/`processing` — a caller checking `if (body.result)` doesn't need to check `status` first.

---

### 📤 Response

#### ✅ Thành công — Đang xử lý / Success — Processing

**HTTP Status:** `200 OK`

```json
{j(jobs_200_processing)}
```

#### ✅ Thành công — Hoàn tất / Success — Completed

**HTTP Status:** `200 OK`

```json
{j(jobs_200_completed)}
```

| Field | Type | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
| `id` | string (uuid) | Job id | Job id |
| `status` | enum | `queued` \\| `processing` \\| `completed` \\| `failed` | Same enum |
| `result.markdown` | string | Nội dung bài viết dạng markdown | The article body, in markdown |
| `result.title` | string | Tiêu đề bài viết | The article's title |
| `result.wordCount` | integer | Số từ | Word count |
| `result.readingTimeMinutes` | integer | Thời gian đọc ước tính (phút) | Estimated reading time, in minutes |

#### ✅ Thành công — Thất bại / Success — Failed

**HTTP Status:** `200 OK`

```json
{j(jobs_200_failed)}
```

---

{error_response_block("Unauthorized", "unauthorized", 401, jobs_401_example)}

---

{error_response_block("Not Found", "not_found", 404, jobs_404_example)}

---

### ⚠️ Mã lỗi nghiệp vụ / Business error codes

| Code | HTTP | Mô tả (VI) | Description (EN) |
| --- | --- | --- | --- |
| `unauthorized` | 401 | Thiếu, sai định dạng, hoặc key không hợp lệ/đã thu hồi | Missing, malformed, or invalid/revoked bearer key |
| `not_found` | 404 | Không có job với id này, hoặc job thuộc key khác | No job with that id, or it belongs to a different user's key |
"""

jobs_item = {
    "name": "Lấy trạng thái job — Get job",
    "request": {
        "method": "GET",
        "header": [],
        "url": {
            "raw": "{{baseUrl}}/v1/jobs/:id",
            "host": ["{{baseUrl}}"],
            "path": ["v1", "jobs", ":id"],
            "variable": [{"key": "id", "value": "", "description": "job_id returned by POST /v1/articles"}],
        },
        "description": jobs_description,
    },
    "response": [
        {
            "name": "Thành công — Hoàn tất (completed)",
            "originalRequest": {
                "method": "GET", "header": [],
                "url": {"raw": "{{baseUrl}}/v1/jobs/:id", "host": ["{{baseUrl}}"], "path": ["v1", "jobs", ":id"],
                        "variable": [{"key": "id", "value": "5b1e9c2a-2f0e-4b3a-9c9e-2a6a2f0e4b3a"}]},
            },
            "status": "OK", "code": 200, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(jobs_200_completed),
        },
        {
            "name": "Lỗi — Không tìm thấy (not_found)",
            "originalRequest": {
                "method": "GET", "header": [],
                "url": {"raw": "{{baseUrl}}/v1/jobs/:id", "host": ["{{baseUrl}}"], "path": ["v1", "jobs", ":id"],
                        "variable": [{"key": "id", "value": "00000000-0000-0000-0000-000000000000"}]},
            },
            "status": "Not Found", "code": 404, "_postman_previewlanguage": "json",
            "header": [{"key": "Content-Type", "value": "application/json", "type": "text"}],
            "cookie": [], "body": j(jobs_404_example),
        },
    ],
}

print("jobs item built")

# ---------------------------------------------------------------------------
# Collection wrapper
# ---------------------------------------------------------------------------

collection = {
    "info": {
        "_postman_id": "b1a1f6b0-8b3a-4b6a-9c1a-0e5f0a1b2c3d",
        "name": "Outline — Public API",
        "description": (
            "**VI:** Bộ sưu tập Postman cho Public API của Outline (AI Blog Writer) — sinh dàn ý và bài "
            "viết bằng lập trình. Xem `docs/growth-directions.md` (Direction C) và `public/openapi.json` "
            "trong repo — file này được sinh trực tiếp từ đó nên không lệch nhau.\n\n"
            "**EN:** Postman collection for Outline's (AI Blog Writer) public API — generate outlines and "
            "articles programmatically. See `docs/growth-directions.md` (Direction C) and `public/openapi.json` "
            "in the repo — this file is generated straight from it so the two can't drift apart.\n\n"
            "---\n\n"
            "### Bắt đầu / Getting started\n\n"
            "1. Set collection variable `baseUrl` (mặc định `http://localhost:5678/api`; đổi thành domain "
            "deployment thật khi dùng production / defaults to `http://localhost:5678/api` — swap in this "
            "deployment's real origin for production).\n"
            "2. Set collection variable `apiKey` — tạo key trong panel API Keys của app (`blw_live_...`) / "
            "create a key in the app's API Keys panel (`blw_live_...`).\n"
            "3. Mọi request kế thừa auth Bearer từ collection — không cần set lại header Authorization thủ công / "
            "every request inherits Bearer auth from the collection — no need to set the Authorization header by hand."
        ),
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "auth": {
        "type": "bearer",
        "bearer": [{"key": "token", "value": "{{apiKey}}", "type": "string"}],
    },
    "variable": [
        {"key": "baseUrl", "value": "http://localhost:5678/api", "type": "string"},
        {"key": "apiKey", "value": "", "type": "string"},
    ],
    "item": [
        {
            "name": "v1",
            "item": [outlines_item, articles_queued_item, articles_stream_item, jobs_item],
        },
    ],
}

with open(OUT_PATH, "w", encoding="utf-8") as f:
    json.dump(collection, f, ensure_ascii=False, indent=2)

shutil.copy(OUT_PATH, PUBLIC_COPY_PATH)

# round-trip check
with open(OUT_PATH, "r", encoding="utf-8") as f:
    json.load(f)

print("Wrote", OUT_PATH)
print("Copied to", PUBLIC_COPY_PATH)

