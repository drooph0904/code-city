# Folder-District Tune Report — M1c cleanup

## Problem
Folder-fallback districts were over-fragmenting. RealWorld FastAPI produced 14 districts with duplicate display names (two "Models" from `domain`+`models`, two "Core" from `core`+`settings`) and singletons (`migrations`, `versions`, `resources`).

## Fix — Post-process in `to_city_graph()` (`backend/app/analyzer/to_city_graph.py`)

Inserted a three-step post-process AFTER `district_members`/`district_info` are built, BEFORE `districts[]` is emitted. Role districts (`_ROLE_DISTRICT_IDS`) are exempt throughout.

### Step 1 — Merge same-display-name folder districts
- Group folder districts by their display name.
- For each group of 2+, pick the canonical id (most members; tie → alphabetical).
- Absorb non-canonical members into the canonical, delete the non-canonical entry, build a `redirect` map.

### Step 2 — Fold tiny folder districts (<3 files) into `core`
- After step 1, any folder district with `< 3` members is redirected to `core`.
- If `core` doesn't exist yet, it's created with the absorbed district's category.
- `district_info[CORE_ID]` is forced to `("Core", ...)` for display consistency.

### Step 3 — Apply redirects + re-assign palette colors
- All `node["district"]` fields updated via the `redirect` map.
- Folder districts sorted alphabetically; palette `["#B388FF","#F2A93B","#35D0E8","#3FD08A","#4D8DF0","#8B93AD"]` cycled across final sorted ids.
- Role districts keep semantic `CATEGORY_COLOR[dcat]` colors.

## RealWorld FastAPI `/tmp/rwa/app` — Final Districts

| id | name | files |
|----|------|-------|
| api | API Gateway | 21 |
| core | Core | 14 |
| domain | Models | 8 |
| schemas | Schemas | 8 |
| repositories | Repositories | 7 |
| services | Services | 6 |
| db | DB | 3 |
| queries | Queries | 3 |
| entrypoint | Entrypoint | 1 |

9 districts, 0 duplicate names, 0 referential integrity violations.
Before: 14 districts with 2×"Models", 2×"Core", singletons migrations/versions/resources.

## Samasocial Learning Assistant — Role Districts Intact

| id | name | files |
|----|------|-------|
| core | Core | 10 |
| rag | RAG Pipeline | 8 |
| ingestion | Ingestion | 5 |
| api | API Gateway | 3 |
| entrypoint | Entrypoint | 3 |
| evaluation | Evaluation | 2 |

All 5 required role districts present. `models` (2 files) and `scripts` (1 file) folder districts folded into Core. `evaluation` (2 files, role district) correctly NOT folded.

## Tests

**New fixture files added** to `backend/tests/fixtures/mini_repo/`:
- `domain/base_model.py`, `domain/entity.py`, `domain/value_object.py` — 3-file `domain` folder (display: "Models")
- `model/user.py`, `model/product.py`, `model/order.py` — 3-file `model` folder (display: "Models") → triggers same-name merge
- `tiny_util/helper_extra.py` — 1-file folder → triggers fold into core
- `repositories/article_repo.py`, `repositories/tag_repo.py` — padded to keep `repositories` ≥ 3 files

**New test assertions** added (5 tests):
1. `test_no_duplicate_district_display_names` — no two districts share a display name
2. `test_same_display_name_districts_merged` — `domain`+`model` → single "Models" district with files from both
3. `test_tiny_folder_district_folded_into_core` — `tiny_util` (1 file) folded into core; node reassigned
4. `test_role_district_with_few_files_not_folded` — `entrypoint` (1 file) survives as-is
5. `test_referential_integrity_after_merge_fold` — no dangling district references post-process

**Test suite**: 53 passed, 0 failed.

## Files Changed

- `backend/app/analyzer/to_city_graph.py` — post-process block inserted after district_members built
- `backend/tests/test_analyzer.py` — 5 new tests added
- `backend/tests/fixtures/mini_repo/domain/` — 3 new files
- `backend/tests/fixtures/mini_repo/model/` — 3 new files
- `backend/tests/fixtures/mini_repo/tiny_util/` — 1 new file
- `backend/tests/fixtures/mini_repo/repositories/` — 2 new files

## Concerns / Notes

- With 7 folder districts in RealWorld (6-color palette), `services` wraps to index 6 → same color as `core` (#B388FF). The spec says "re-cycle" which implies wrapping; pure uniqueness across all 7 is impossible with a 6-color palette. Role districts also share colors with the palette, so cross-type clashes exist (e.g., `domain` and `entrypoint` both get #35D0E8 in RealWorld). These are structural limitations of the palette size, not bugs.
- The redirect map is applied to node["district"] in-place before district list is built, maintaining referential integrity.
- `district_info[CORE_ID]` is always set to `("Core", ...)` when used as a fold target to ensure consistent display name regardless of which tiny district was absorbed first.
