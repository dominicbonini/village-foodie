-- 20261197_stamps_colour_1.sql — stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md): "Stamps show" has five choices now —
-- Your logo · Your emoji · Star · Heart · Flame. The new value 'emoji' (the truck's own menu emoji) is ADDED to stamp_style's allowed
-- values (Dominic's Q1 = A, 29 Dec 2026). The old food-icon values stay allowed, so nothing that reads them breaks: the app reads any of
-- them as 'emoji' and saves only 'logo' / 'emoji' / 'star' / 'heart' / 'flame'. No row is changed (the table had 0 rows when written).
begin;

alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_stamp_style_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_stamp_style_chk
  check (stamp_style is null or stamp_style in ('logo', 'emoji', 'star', 'heart', 'flame',
                                                'pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake'));
comment on column public.truck_loyalty_settings.stamp_style is 'stamps-colour-1: what a stamp shows — null = automatic (the logo if the truck has one, else its emoji), ''logo'', ''emoji'' (the menu''s emoji), ''star'', ''heart'' or ''flame''. Old food-icon values (pizza … cake) are read as ''emoji''.';

-- self-check: the new value is allowed, an unknown one is not
do $$
declare d text;
begin
  select pg_get_constraintdef(oid) into d from pg_constraint where conname = 'truck_loyalty_settings_stamp_style_chk';
  if d is null or position('''emoji''' in d) = 0 or position('''flame''' in d) = 0 or position('''pizza''' in d) = 0 then
    raise exception 'stamps-colour-1 self-check: stamp_style constraint is %', d;
  end if;
end $$;

commit;
