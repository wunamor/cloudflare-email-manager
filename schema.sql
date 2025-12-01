DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS codes;
-- 如果你想保留邮件记录，请保持下面这行注释状态；如果想清空邮件，请取消注释
DROP TABLE IF EXISTS emails;

-- 1. 新增：清理可能存在的旧域名表，防止冲突
DROP TABLE IF EXISTS domains;

-- 2. 用户表
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL, -- 邮箱作为账号
    password TEXT NOT NULL,     -- 加密后的密码
    role TEXT DEFAULT 'user',   -- 'admin' 或 'user'
    is_blocked INTEGER DEFAULT 0, -- 1代表被拉黑
    created_at INTEGER
);

-- 3. 注册码表
CREATE TABLE IF NOT EXISTS codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    max_uses INTEGER DEFAULT 1,
    used_count INTEGER DEFAULT 0,
    assign_role TEXT DEFAULT 'user', -- 新增：这个码注册出来是什么角色
    created_by TEXT,
    created_at INTEGER
);

-- 4. 邮件表
CREATE TABLE IF NOT EXISTS emails (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    recipient TEXT, -- 接收者邮箱
    sender TEXT,
    subject TEXT,
    body TEXT,
    created_at INTEGER
);

-- 5. 域名管理表
CREATE TABLE IF NOT EXISTS domains (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain TEXT UNIQUE NOT NULL, -- 例如 @jhb.edu.kg
    created_at INTEGER
);

-- ==========================================
-- 🔥 6. 初始化数据
-- ==========================================

-- 6.1 初始化域名 (换成你自己的)
INSERT OR IGNORE INTO domains (domain, created_at) VALUES ('@wunamor.edu.pl', 1700000000000);

-- 6.2 🔥 初始化管理员注册码 (这就是你要求的改动)
-- 解释：插入一个码 'admin_init_888'，可用 1 次，角色为 'admin'
INSERT OR IGNORE INTO codes (code, max_uses, used_count, assign_role, created_by, created_at) 
VALUES ('admin_init_888', 1, 0, 'admin', 'System', 1700000000000);