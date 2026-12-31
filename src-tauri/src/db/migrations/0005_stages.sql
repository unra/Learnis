-- 计划的阶段（#143）：一个计划分成几段来做，同一时间只进行一段，每日目标只由进行中的那段产生。
-- 两头都是「哪一天 + 那天的哪一刻」：平时只有日期，按整天算；当天换阶段时才有时刻。
CREATE TABLE stages (
    id                     INTEGER PRIMARY KEY,
    plan_id                INTEGER NOT NULL REFERENCES plans (id) ON DELETE CASCADE,
    name                   TEXT    NOT NULL,
    goal                   TEXT    NOT NULL DEFAULT '',
    estimate_minutes       INTEGER CHECK (estimate_minutes > 0),
    -- 延长过的，这里留着最初的预估
    first_estimate_minutes INTEGER CHECK (first_estimate_minutes > 0),
    due_date               TEXT,
    -- 从哪天开始；为空表示还没开始
    start_date             TEXT,
    -- 那天从哪一刻起；为空表示从 0 点起
    start_at               INTEGER,
    -- 做到哪天（含）；为空表示还没做完
    end_date               TEXT,
    -- 那天到哪一刻为止；为空表示整天都算
    end_at                 INTEGER,
    created_at             INTEGER NOT NULL,
    updated_at             INTEGER NOT NULL,
    CHECK (start_date IS NOT NULL OR (start_at IS NULL AND end_date IS NULL)),
    CHECK (end_date IS NOT NULL OR end_at IS NULL)
) STRICT;

CREATE INDEX stages_plan ON stages (plan_id);
-- 同一个计划最多只有一个进行中的阶段
CREATE UNIQUE INDEX stages_one_current ON stages (plan_id)
    WHERE start_date IS NOT NULL AND end_date IS NULL;

-- 已有的计划整个变成第一个阶段：目标说明、总时长、期限都归它
INSERT INTO stages (plan_id, name, goal, estimate_minutes, due_date, start_date, created_at, updated_at)
SELECT id, '第 1 阶段', goal, total_minutes, end_date, start_date, created_at, updated_at FROM plans;

-- 计划自己的总时长和期限从此只用来看长期进度，可以不设
ALTER TABLE plans ALTER COLUMN total_minutes DROP NOT NULL;
ALTER TABLE plans ALTER COLUMN end_date DROP NOT NULL;
UPDATE plans SET goal = '', total_minutes = NULL, end_date = NULL;
