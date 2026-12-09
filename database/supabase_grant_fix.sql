-- Chạy đoạn SQL này trên Supabase Dashboard -> SQL Editor nếu bạn đã chạy supabase_setup.sql trước đó
-- Mục đích: Cấp quyền cho Backend (role service_role / sb_secret_...) truy cập các bảng trong schema public

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;

NOTIFY pgrst, 'reload schema';
