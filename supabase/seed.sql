-- Gangnam Station demo data. Apply after the Forkstar migrations.
-- These Auth users own demo data and have no sign-in credentials.
begin;

insert into auth.users (
  id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new,
  email_change_token_current, reauthentication_token, phone_change, phone_change_token
)
select id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       email, jsonb_build_object('display_name', display_name), now(), now(),
       '', '', '', '', '', '', '', ''
from (values
  ('764ae1c8-c338-4b17-9cad-4f710c4c3301'::uuid, 'gangnam-lunch@forkstar.invalid', '포크스타 점심 데모'),
  ('764ae1c8-c338-4b17-9cad-4f710c4c3302'::uuid, 'gangnam-dinner@forkstar.invalid', '포크스타 저녁 데모')
) as demo(id, email, display_name)
on conflict (id) do nothing;

insert into public.collections (id, owner_id, title, is_public)
values
  ('764ae1c8-c338-4b17-9cad-4f710c4c3311', '764ae1c8-c338-4b17-9cad-4f710c4c3301', '강남역 점심 맛집 · 데모', true),
  ('764ae1c8-c338-4b17-9cad-4f710c4c3312', '764ae1c8-c338-4b17-9cad-4f710c4c3302', '강남역 저녁 맛집 · 데모', true)
on conflict (id) do nothing;

insert into public.places (id, owner_id, name, latitude, longitude)
values
  -- 강남구 테헤란로4길 46. https://localview.co.kr/store/view.asp?seq=AxitAxNpAQRN
  ('764ae1c8-c338-4b17-9cad-4f710c4c3321', '764ae1c8-c338-4b17-9cad-4f710c4c3301', '을밀대 강남점', 37.4955235, 127.0307360),
  -- 강남구 강남대로98길 12-5. https://www.tabling.co.kr/place/677ccba266de5f06987d9a7c
  ('764ae1c8-c338-4b17-9cad-4f710c4c3322', '764ae1c8-c338-4b17-9cad-4f710c4c3301', '땀땀', 37.5004148, 127.0279735),
  -- 서초구 강남대로 435. https://restaurants.fiveguys.co.kr/ko_kr/seocho-gu/435-gangnam-daero
  ('764ae1c8-c338-4b17-9cad-4f710c4c3323', '764ae1c8-c338-4b17-9cad-4f710c4c3301', '파이브가이즈 강남', 37.5011826, 127.0255738),
  -- 강남구 봉은사로18길 90. https://www.diningcode.com/profile.php?rid=E4fy3ENsBpaF
  ('764ae1c8-c338-4b17-9cad-4f710c4c3324', '764ae1c8-c338-4b17-9cad-4f710c4c3302', '자매수산', 37.5008631, 127.0277196),
  -- 강남구 강남대로102길 31. https://linewalk.co/ko/seoul/gangnam/rest-bribeet-gangnam
  ('764ae1c8-c338-4b17-9cad-4f710c4c3325', '764ae1c8-c338-4b17-9cad-4f710c4c3302', '브리비트 강남역점', 37.5030880, 127.0277480),
  -- 강남구 강남대로110길 19-1. https://wso.purpleo.kr/article/12307
  ('764ae1c8-c338-4b17-9cad-4f710c4c3326', '764ae1c8-c338-4b17-9cad-4f710c4c3302', '정돈 강남점', 37.5039330, 127.0264420)
on conflict (id) do nothing;

insert into public.collection_places (collection_id, place_id, position)
values
  ('764ae1c8-c338-4b17-9cad-4f710c4c3311', '764ae1c8-c338-4b17-9cad-4f710c4c3321', 1),
  ('764ae1c8-c338-4b17-9cad-4f710c4c3311', '764ae1c8-c338-4b17-9cad-4f710c4c3322', 2),
  ('764ae1c8-c338-4b17-9cad-4f710c4c3311', '764ae1c8-c338-4b17-9cad-4f710c4c3323', 3),
  ('764ae1c8-c338-4b17-9cad-4f710c4c3312', '764ae1c8-c338-4b17-9cad-4f710c4c3324', 1),
  ('764ae1c8-c338-4b17-9cad-4f710c4c3312', '764ae1c8-c338-4b17-9cad-4f710c4c3325', 2),
  ('764ae1c8-c338-4b17-9cad-4f710c4c3312', '764ae1c8-c338-4b17-9cad-4f710c4c3326', 3)
on conflict (collection_id, place_id) do nothing;

commit;
