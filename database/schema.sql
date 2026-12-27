IF DB_ID('krikbuzz_live') IS NULL
BEGIN
    CREATE DATABASE krikbuzz_live;
END
GO

USE krikbuzz_live;
GO

IF OBJECT_ID('dbo.users', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.users (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        email NVARCHAR(255) NOT NULL UNIQUE,
        password_hash NVARCHAR(255) NOT NULL,
        name NVARCHAR(120) NOT NULL,
        role NVARCHAR(20) NOT NULL DEFAULT 'fan',
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

IF OBJECT_ID('dbo.matches', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.matches (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        title NVARCHAR(200) NOT NULL,
        venue NVARCHAR(200) NOT NULL DEFAULT '',
        team_a NVARCHAR(120) NOT NULL,
        team_a_short NVARCHAR(10) NOT NULL,
        team_b NVARCHAR(120) NOT NULL,
        team_b_short NVARCHAR(10) NOT NULL,
        total_overs INT NOT NULL DEFAULT 5,
        status NVARCHAR(20) NOT NULL DEFAULT 'live',
        edition INT NOT NULL DEFAULT 1,
        innings INT NOT NULL DEFAULT 1,
        target INT NULL,
        last_seq INT NOT NULL DEFAULT 0,
        result_text NVARCHAR(300) NOT NULL DEFAULT '',
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
    );
END
GO

IF OBJECT_ID('dbo.balls', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.balls (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        match_id NVARCHAR(64) NOT NULL,
        seq INT NOT NULL,
        edition INT NOT NULL DEFAULT 1,
        innings INT NOT NULL,
        over_num INT NOT NULL,
        ball_in_over INT NOT NULL,
        over_display NVARCHAR(16) NOT NULL,
        batsman NVARCHAR(120) NOT NULL,
        bowler NVARCHAR(120) NOT NULL,
        bat_runs INT NOT NULL DEFAULT 0,
        extras INT NOT NULL DEFAULT 0,
        extra_type NVARCHAR(20) NOT NULL DEFAULT 'none',
        is_legal BIT NOT NULL DEFAULT 1,
        is_wicket BIT NOT NULL DEFAULT 0,
        wicket_type NVARCHAR(40) NOT NULL DEFAULT '',
        dismissed_player NVARCHAR(120) NOT NULL DEFAULT '',
        commentary NVARCHAR(500) NOT NULL DEFAULT '',
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT uq_balls_match_seq UNIQUE (match_id, seq),
        CONSTRAINT fk_balls_match FOREIGN KEY (match_id) REFERENCES dbo.matches(id)
    );
    CREATE INDEX idx_balls_match_edition ON dbo.balls (match_id, edition, innings, over_num);
END
GO

IF OBJECT_ID('dbo.predictions', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.predictions (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        match_id NVARCHAR(64) NOT NULL,
        user_id NVARCHAR(64) NOT NULL,
        user_name NVARCHAR(120) NOT NULL,
        edition INT NOT NULL DEFAULT 1,
        innings INT NOT NULL,
        over_num INT NOT NULL,
        bucket NVARCHAR(10) NOT NULL,
        actual_runs INT NULL,
        actual_bucket NVARCHAR(10) NULL,
        points INT NOT NULL DEFAULT 0,
        scored BIT NOT NULL DEFAULT 0,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT uq_pred_once UNIQUE (match_id, user_id, edition, innings, over_num),
        CONSTRAINT fk_pred_match FOREIGN KEY (match_id) REFERENCES dbo.matches(id),
        CONSTRAINT fk_pred_user FOREIGN KEY (user_id) REFERENCES dbo.users(id)
    );
    CREATE INDEX idx_pred_lookup ON dbo.predictions (match_id, edition, innings, over_num, scored);
END
GO

IF OBJECT_ID('dbo.chat_messages', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.chat_messages (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        match_id NVARCHAR(64) NOT NULL,
        user_id NVARCHAR(64) NOT NULL,
        user_name NVARCHAR(120) NOT NULL,
        text NVARCHAR(500) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT fk_chat_match FOREIGN KEY (match_id) REFERENCES dbo.matches(id)
    );
    CREATE INDEX idx_chat_match_time ON dbo.chat_messages (match_id, created_at DESC);
END
GO

IF OBJECT_ID('dbo.innings_summaries', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.innings_summaries (
        id NVARCHAR(64) NOT NULL PRIMARY KEY,
        match_id NVARCHAR(64) NOT NULL,
        edition INT NOT NULL DEFAULT 1,
        innings INT NOT NULL,
        summary NVARCHAR(800) NOT NULL,
        highlights_json NVARCHAR(MAX) NOT NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME(),
        CONSTRAINT uq_summary_innings UNIQUE (match_id, edition, innings),
        CONSTRAINT fk_summary_match FOREIGN KEY (match_id) REFERENCES dbo.matches(id)
    );
END
GO