-- Private library foundation; additive migration. No existing content or roles are changed.
BEGIN;
CREATE SCHEMA joelma_library_private;
REVOKE ALL ON SCHEMA joelma_library_private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA joelma_library_private TO authenticated;

CREATE FUNCTION joelma_library_private.is_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users AS u
    JOIN private.admin_users AS a ON lower(a.email)=lower(u.email)
    WHERE u.id = (SELECT auth.uid()) AND u.email_confirmed_at IS NOT NULL
  );
$$;
CREATE FUNCTION joelma_library_private.is_active_member() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.joelma_profiles AS p
    WHERE p.user_id=(SELECT auth.uid()) AND p.active=true);
$$;
REVOKE ALL ON FUNCTION joelma_library_private.is_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION joelma_library_private.is_active_member() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION joelma_library_private.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION joelma_library_private.is_active_member() TO authenticated;

CREATE TABLE public.joelma_library_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 200),
  description text NOT NULL DEFAULT '' CHECK (length(description)<=3000),
  collection text NOT NULL CHECK (collection IN ('course','vip')),
  kind text NOT NULL CHECK (kind IN ('text','video','pdf','image')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  text_content text NOT NULL DEFAULT '' CHECK (length(text_content)<=100000),
  object_path text UNIQUE CHECK (object_path IS NULL OR length(object_path) BETWEEN 1 AND 500),
  legacy_wp_id bigint UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT library_published_payload CHECK (status <> 'published' OR
    (kind = 'text' AND length(trim(text_content)) > 0) OR
    (kind <> 'text' AND object_path IS NOT NULL))
);
CREATE TABLE public.joelma_library_grants (
  user_id uuid NOT NULL REFERENCES public.joelma_profiles(user_id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES public.joelma_library_items(id) ON DELETE CASCADE,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,item_id)
);
CREATE TABLE public.joelma_library_vip_grants (
  user_id uuid PRIMARY KEY REFERENCES public.joelma_profiles(user_id) ON DELETE CASCADE,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.joelma_library_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.joelma_library_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.joelma_library_vip_grants ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.joelma_library_items, public.joelma_library_grants, public.joelma_library_vip_grants FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.joelma_library_items, public.joelma_library_grants, public.joelma_library_vip_grants TO authenticated;
GRANT ALL ON public.joelma_library_items, public.joelma_library_grants, public.joelma_library_vip_grants TO service_role;

CREATE POLICY library_grant_read ON public.joelma_library_grants FOR SELECT TO authenticated
USING (user_id=(SELECT auth.uid()) OR (SELECT joelma_library_private.is_admin()));
CREATE POLICY library_grant_admin_insert ON public.joelma_library_grants FOR INSERT TO authenticated
WITH CHECK ((SELECT joelma_library_private.is_admin()));
CREATE POLICY library_grant_admin_update ON public.joelma_library_grants FOR UPDATE TO authenticated
USING ((SELECT joelma_library_private.is_admin())) WITH CHECK ((SELECT joelma_library_private.is_admin()));
CREATE POLICY library_vip_read ON public.joelma_library_vip_grants FOR SELECT TO authenticated
USING (user_id=(SELECT auth.uid()) OR (SELECT joelma_library_private.is_admin()));
CREATE POLICY library_vip_admin_insert ON public.joelma_library_vip_grants FOR INSERT TO authenticated
WITH CHECK ((SELECT joelma_library_private.is_admin()));
CREATE POLICY library_vip_admin_update ON public.joelma_library_vip_grants FOR UPDATE TO authenticated
USING ((SELECT joelma_library_private.is_admin())) WITH CHECK ((SELECT joelma_library_private.is_admin()));

CREATE POLICY library_item_read ON public.joelma_library_items FOR SELECT TO authenticated USING (
  (SELECT joelma_library_private.is_admin()) OR
  (status='published' AND (SELECT joelma_library_private.is_active_member()) AND (
    (collection='course' AND EXISTS (SELECT 1 FROM public.joelma_library_grants AS g
      WHERE g.item_id=joelma_library_items.id AND g.user_id=(SELECT auth.uid())
        AND g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at>now())))
    OR (collection='vip' AND EXISTS (SELECT 1 FROM public.joelma_library_vip_grants AS g
      WHERE g.user_id=(SELECT auth.uid()) AND g.revoked_at IS NULL
        AND (g.expires_at IS NULL OR g.expires_at>now())))
  ))
);
CREATE POLICY library_item_admin_insert ON public.joelma_library_items FOR INSERT TO authenticated
WITH CHECK ((SELECT joelma_library_private.is_admin()));
CREATE POLICY library_item_admin_update ON public.joelma_library_items FOR UPDATE TO authenticated
USING ((SELECT joelma_library_private.is_admin())) WITH CHECK ((SELECT joelma_library_private.is_admin()));

INSERT INTO storage.buckets (id,name,public) VALUES ('joelma-library-private','joelma-library-private',false);
CREATE POLICY joelma_library_storage_read ON storage.objects FOR SELECT TO authenticated
USING (bucket_id='joelma-library-private' AND (
  (SELECT joelma_library_private.is_admin()) OR
  ((SELECT joelma_library_private.is_active_member()) AND EXISTS (
    SELECT 1 FROM public.joelma_library_items AS i WHERE i.object_path=storage.objects.name AND i.status='published'
  ))
));
CREATE POLICY joelma_library_storage_admin_insert ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id='joelma-library-private' AND (SELECT joelma_library_private.is_admin()));
CREATE POLICY joelma_library_storage_admin_update ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id='joelma-library-private' AND (SELECT joelma_library_private.is_admin()))
WITH CHECK (bucket_id='joelma-library-private' AND (SELECT joelma_library_private.is_admin()));
COMMIT;