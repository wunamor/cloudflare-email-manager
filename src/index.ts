import PostalMime from 'postal-mime';
import { compare, hash } from 'bcryptjs';
import { sign, verify } from 'jsonwebtoken';

const JWT_SECRET = "change_this_to_random_secret";

export interface Env { 
  DB: D1Database;
  RESEND_API_KEY: string;
  API_URL: string; // ✅ 取消注释
  ASSETS: Fetcher;
} 

export default {
    async email(message: ForwardableEmailMessage, env: Env, ctx: ExecutionContext) {
        let recipient = message.to;
        const sender = message.from;
        try {
            const parser = new PostalMime();
            const rawEmail = await new Response(message.raw).arrayBuffer();
            const parsedEmail = await parser.parse(rawEmail);
            recipient = message.to.toLowerCase();
            const subject = parsedEmail.subject || "(无题)";
            const body = parsedEmail.text || parsedEmail.html || ""; 

            await env.DB.prepare(`INSERT INTO emails (recipient, sender, subject, body, created_at) VALUES (?, ?, ?, ?, ?)`).bind(recipient, sender, subject, body, Date.now()).run();
        } catch (e: any) {
            try {
                const errorMsg = `Error: ${e.message}\nStack: ${e.stack}`;
                await env.DB.prepare(`INSERT INTO emails (recipient, sender, subject, body, created_at) VALUES (?, ?, ?, ?, ?)`).bind(recipient, "system@debug", "❌ 崩溃报告", errorMsg, Date.now()).run();
            } catch (dbError) {}
        }
    },

    async fetch(request: Request, env: Env): Promise<Response> {
        const url = new URL(request.url);
        const path = url.pathname.replace(/\/$/, ""); 
        const method = request.method;
        
        const headers = {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS, DELETE",
            "Access-Control-Allow-Headers": "Content-Type, Authorization"
        };

        if (method === "OPTIONS") return new Response(null, { headers });

        try {
            // 🔥 [配置接口]
            if (path === '/api/config' && method === 'GET') {
                return json({ apiUrl: env.API_URL || "" }, headers);
            }

            // === 1. 公开接口 ===
            if (path === '/api/domains' && method === 'GET') {
                const res = await env.DB.prepare("SELECT * FROM domains ORDER BY created_at ASC").all();
                return json(res.results.map((r: any) => r.domain), headers);
            }

            if (path === '/api/register' && method === 'POST') {
                const { email, password, code } = await request.json();
                const cleanEmail = email.toLowerCase();
                
                // 🔥 逻辑修复：完整还原注册逻辑
                const codeRecord: any = await env.DB.prepare("SELECT * FROM codes WHERE code = ?").bind(code).first();
                if (!codeRecord || codeRecord.used_count >= codeRecord.max_uses) {
                    return err("注册码无效或已耗尽", headers);
                }
                
                const role = codeRecord.assign_role || 'user';
                await env.DB.prepare("UPDATE codes SET used_count = used_count + 1 WHERE id = ?").bind(codeRecord.id).run();

                if (role !== 'admin') {
                    const domainsResult = await env.DB.prepare("SELECT domain FROM domains").all();
                    const allowedDomains = domainsResult.results.map((r:any) => r.domain);
                    if (!allowedDomains.some((d: string) => cleanEmail.endsWith(d))) return err(`域名无效`, headers);
                }

                const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(cleanEmail).first();
                if (existing) return err("该邮箱已注册", headers);

                const hashedPassword = await hash(password, 10);
                await env.DB.prepare("INSERT INTO users (email, password, role, created_at) VALUES (?, ?, ?, ?)").bind(cleanEmail, hashedPassword, role, Date.now()).run();
                return json({ success: true }, headers); 
            }

            if (path === '/api/login' && method === 'POST') {
                const { email, password } = await request.json();
                const user: any = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email.toLowerCase()).first();
                if (!user) return err("用户不存在", headers);
                if (!await compare(password, user.password)) return err("密码错误", headers);
                
                const token = sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
                return json({ token, role: user.role, email: user.email, is_blocked: user.is_blocked===1 }, headers);
            }

            // === 2. 鉴权逻辑 ===
            const authPayload = await verifyToken(request, headers);
            if (!authPayload) return err("Token Invalid", headers, 401);

            const latestUser: any = await env.DB.prepare("SELECT id, role, is_blocked, email FROM users WHERE id = ?").bind(authPayload.id).first();
            if (!latestUser) return err("用户不存在", headers, 401);
            if (latestUser.is_blocked === 1) return err("ACCOUNT_BLOCKED", headers, 403);

            const auth = latestUser; 

            // === 3. 业务接口 ===
            if (path === '/api/ping') {
                return json({ status: 'ok', role: auth.role }, headers);
            }
            
            if (path === '/api/my-emails') {
                const results = await env.DB.prepare("SELECT * FROM emails WHERE recipient = ? ORDER BY created_at DESC LIMIT 50").bind(auth.email).all(); 
                return json(results.results, headers);
            }

            if (path === '/api/change-password' && method === 'POST') {
                const { newPassword } = await request.json();
                await env.DB.prepare("UPDATE users SET password = ? WHERE id = ?").bind(await hash(newPassword, 10), auth.id).run();
                return json({ success: true }, headers);
            }

            // === 4. 管理员接口 ===
            if (path.startsWith('/api/admin')) {
                if (auth.role !== 'admin') return err("Forbidden", headers, 403);
                
                if (path === '/api/admin/users') return json((await env.DB.prepare("SELECT * FROM users ORDER BY created_at DESC").all()).results, headers);
                if (path === '/api/admin/codes') return json((await env.DB.prepare("SELECT * FROM codes ORDER BY created_at DESC").all()).results, headers);
                
                // 🔥 逻辑修复：补全管理员逻辑
                if (path === '/api/admin/create-code' && method === 'POST') {
                    const { code, maxUses, targetRole } = await request.json();
                    await env.DB.prepare("INSERT INTO codes (code, max_uses, assign_role, created_by, created_at) VALUES (?, ?, ?, ?, ?)")
                        .bind(code, maxUses || 1, targetRole || 'user', auth.email, Date.now()).run();
                    return json({ success: true }, headers);
                }

                if (path === '/api/admin/domains-list') return json((await env.DB.prepare("SELECT * FROM domains ORDER BY created_at DESC").all()).results, headers);
                
                if (path === '/api/admin/add-domain' && method === 'POST') {
                    const { domain } = await request.json();
                    try { await env.DB.prepare("INSERT INTO domains (domain, created_at) VALUES (?, ?)").bind(domain, Date.now()).run(); return json({ success: true }, headers); } catch (e) { return err("域名已存在", headers); }
                }
                
                if (path === '/api/admin/delete-domain' && method === 'POST') {
                    const { id } = await request.json();
                    await env.DB.prepare("DELETE FROM domains WHERE id = ?").bind(id).run();
                    return json({ success: true }, headers);
                }

                if (path === '/api/admin/toggle-block' && method === 'POST') {
                     const { userId, block } = await request.json();
                     await env.DB.prepare("UPDATE users SET is_blocked = ? WHERE id = ?").bind(block ? 1 : 0, userId).run();
                     return json({ success: true }, headers);
                }

                if (path === '/api/admin/send-email' && method === 'POST') {
                    const { to, subject, content } = await request.json();
                    if (!env.RESEND_API_KEY) return err("未配置 RESEND_API_KEY", headers);
                    const resendReq = await fetch("https://api.resend.com/emails", {
                        method: "POST",
                        headers: { "Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
                        body: JSON.stringify({ from: `管理员 <admin@wunamor.ggff.net>`, to: [to], subject: subject, html: content })
                    });
                    if (resendReq.ok) return json({ success: true }, headers);
                    else { const errorData: any = await resendReq.json(); return err(`发送失败: ${errorData.message || '未知错误'}`, headers); }
                }
            }

            // 🔥 核心修复：如果不是 API 请求，就返回静态页面 index.html
            // 之前这里直接返回 404，导致页面打不开
            return env.ASSETS.fetch(request);

        } catch (e: any) { return err(e.message, headers, 500); }
    }
};

function json(data: any, headers: any, status = 200) { return new Response(JSON.stringify(data), { status, headers }); }
function err(msg: string, headers: any, status = 400) { return new Response(JSON.stringify({ error: msg }), { status, headers }); }
async function verifyToken(req: Request, headers: any) {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return null;
    try { return verify(authHeader.replace('Bearer ', ''), JWT_SECRET) as any; } catch { return null; }
}