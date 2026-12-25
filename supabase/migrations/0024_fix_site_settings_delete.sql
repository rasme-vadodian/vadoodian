-- =============================================================
-- ۰۰۲۴ — اصلاح DELETE در ذخیرهٔ تنظیمات صفحهٔ اول منو
-- افزودن شرط WHERE برای سازگاری با افزونهٔ safeupdate (Supabase)
-- اجرا: node scripts/db.mjs run supabase/migrations/0024_fix_site_settings_delete.sql
-- =============================================================

alter table public.site_settings
  add column if not exists instagram_url text not null default '';

-- ذخیرهٔ اتمیک تنظیمات صفحهٔ اول منو + اسلایدها + لینک اینستاگرام.
create or replace function public.admin_save_site_settings(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_slides jsonb := coalesce(p_payload->'slides', '[]'::jsonb);
  v_count integer;
  v_interval integer := coalesce((p_payload->>'intervalSeconds')::integer, 5);
  v_autoplay boolean := coalesce((p_payload->>'autoplay')::boolean, true);
  v_instagram_url text := btrim(coalesce(p_payload->>'instagramUrl', ''));
  v_has_instagram boolean := p_payload ? 'instagramUrl';
  v_slide jsonb;
  v_title text;
  v_subtitle text;
  v_image text;
  v_idx integer;
  v_first_title text;
  v_first_subtitle text;
  v_first_image text;
begin
  if not public.is_admin() then
    return jsonb_build_object('ok', false, 'message', 'دسترسی مدیر فعال لازم است.');
  end if;

  if jsonb_typeof(v_slides) <> 'array' then
    return jsonb_build_object('ok', false, 'message', 'ساختار اسلایدها معتبر نیست.');
  end if;

  v_count := jsonb_array_length(v_slides);
  if v_count < 1 then
    return jsonb_build_object('ok', false, 'message', 'حداقل یک اسلاید باید ثبت شود.');
  end if;

  if v_count > 10 then
    return jsonb_build_object('ok', false, 'message', 'حداکثر ۱۰ اسلاید قابل ثبت است.');
  end if;

  if v_interval < 2 or v_interval > 30 then
    return jsonb_build_object('ok', false, 'message', 'سرعت جابه‌جایی باید بین ۲ تا ۳۰ ثانیه باشد.');
  end if;

  if v_has_instagram then
    if char_length(v_instagram_url) > 500 then
      return jsonb_build_object('ok', false, 'message', 'لینک اینستاگرام بیش از حد طولانی است.');
    end if;
    if v_instagram_url <> '' and v_instagram_url !~* '^https?://[^\s]+$' then
      return jsonb_build_object('ok', false, 'message', 'لینک اینستاگرام باید با http:// یا https:// شروع شود.');
    end if;
  end if;

  -- اعتبارسنجی همهٔ اسلایدها قبل از هر تغییری در دیتابیس.
  for v_idx in 0 .. v_count - 1 loop
    v_slide := v_slides->v_idx;
    v_title := btrim(coalesce(v_slide->>'title', ''));
    v_subtitle := btrim(coalesce(v_slide->>'subtitle', ''));
    v_image := btrim(coalesce(v_slide->>'image', ''));

    if v_image = '' then
      return jsonb_build_object('ok', false, 'message', 'تصویر همهٔ اسلایدها الزامی است.');
    end if;
    if char_length(v_image) > 2048 then
      return jsonb_build_object('ok', false, 'message', 'نشانی تصویر اسلاید بیش از حد طولانی است.');
    end if;
    if v_title = '' then
      return jsonb_build_object('ok', false, 'message', 'عنوان همهٔ اسلایدها الزامی است.');
    end if;
    if char_length(v_title) > 90 then
      return jsonb_build_object('ok', false, 'message', 'عنوان اسلاید حداکثر ۹۰ کاراکتر است.');
    end if;
    if char_length(v_subtitle) > 160 then
      return jsonb_build_object('ok', false, 'message', 'زیرعنوان اسلاید حداکثر ۱۶۰ کاراکتر است.');
    end if;
  end loop;

  v_first_title := btrim(coalesce(v_slides->0->>'title', ''));
  v_first_subtitle := btrim(coalesce(v_slides->0->>'subtitle', ''));
  v_first_image := btrim(coalesce(v_slides->0->>'image', ''));

  -- فیلدهای قدیمی بنر با اسلاید اول همگام می‌شوند (سازگاری با fallback و کتابخانه رسانه).
  update public.site_settings
     set hero_title = v_first_title,
         hero_subtitle = v_first_subtitle,
         hero_image_url = v_first_image,
         hero_autoplay = v_autoplay,
         hero_interval_seconds = v_interval,
         service_title = btrim(coalesce(p_payload->>'serviceTitle', service_title)),
         service_description = btrim(coalesce(p_payload->>'serviceDescription', service_description)),
         service_phone_label = btrim(coalesce(p_payload->>'servicePhoneLabel', service_phone_label)),
         service_phone = btrim(coalesce(p_payload->>'servicePhone', service_phone)),
         service_icon = coalesce(
           nullif(btrim(coalesce(p_payload->>'serviceIcon', '')), ''),
           'room_service'
         ),
         instagram_url = case
           when v_has_instagram then v_instagram_url
           else instagram_url
         end,
         updated_at = now()
   where id = 1;

  if not found then
    insert into public.site_settings (id)
    values (1)
    on conflict (id) do nothing;
  end if;

  delete from public.hero_slides where id is not null;

  for v_idx in 0 .. v_count - 1 loop
    v_slide := v_slides->v_idx;
    insert into public.hero_slides (image_url, title, subtitle, sort_order)
    values (
      btrim(coalesce(v_slide->>'image', '')),
      btrim(coalesce(v_slide->>'title', '')),
      btrim(coalesce(v_slide->>'subtitle', '')),
      v_idx
    );
  end loop;

  return jsonb_build_object('ok', true);
exception
  when others then
    return jsonb_build_object(
      'ok', false,
      'message', coalesce(sqlerrm, 'ذخیرهٔ تنظیمات صفحهٔ اول منو ناموفق بود.')
    );
end;
$$;

revoke all on function public.admin_save_site_settings(jsonb) from public;
grant execute on function public.admin_save_site_settings(jsonb) to authenticated;

-- گزارش
select
  (select count(*) from public.hero_slides) as hero_slides_count,
  (select position('delete from public.hero_slides where' in prosrc) > 0
     from pg_proc where proname = 'admin_save_site_settings') as delete_has_where;
