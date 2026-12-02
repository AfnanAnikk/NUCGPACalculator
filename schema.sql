CREATE TABLE IF NOT EXISTS student_results (
  id SERIAL PRIMARY KEY,
  roll VARCHAR(32) NOT NULL,
  registration VARCHAR(32) NOT NULL,
  exam_year VARCHAR(8) NOT NULL,
  name TEXT NOT NULL,
  status VARCHAR(64) NOT NULL,
  cgpa NUMERIC(4, 2) NOT NULL,
  grades JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (roll, registration, exam_year)
);
