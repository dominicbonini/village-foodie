-- 20261157_menu_import_pages_1_test_demo.sql — menu-import-pages-1 (15 December 2026, docs/menu-import-pages-1-report.md): THE TEST
-- DEMO'S TWO EVENTS.
--
-- WHY: Dominic asked for the test demo built by the menu-import-pages-1 harness (B2, one real 2-page build from the live pop-up on
-- localhost) to be deleted (Q3, 15 Dec 2026). The demo itself — truck demo-vvx0fm5ydtern2bsbc3epvd03q, its demo_sessions row, menu
-- and both stored pages — was removed first with the app's own path (deleteDemoMenuFiles + deleteTruckCascade, what Admin's delete
-- and the hourly sweep run). That path keeps demo_events on purpose (the funnel counts survive a deleted demo), so this test build
-- would still count once in Admin › Demos. These are its only two rows: build_ok and menu_viewed.
-- GUARD: deletes only demo_events rows of that one demo id, only if the demo truck and its session are already gone and there are
-- exactly two rows (build_ok, menu_viewed). Otherwise it raises and deletes nothing. Run twice, the second run raises (no rows).

begin;

do $$
declare matched integer; removed integer;
begin
  select count(*) into matched from public.trucks where id = 'demo-vvx0fm5ydtern2bsbc3epvd03q';
  if matched <> 0 then
    raise exception 'menu-import-pages-1: the demo truck demo-vvx0fm5ydtern2bsbc3epvd03q still exists — delete the demo first';
  end if;

  select count(*) into matched from public.demo_sessions where truck_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q';
  if matched <> 0 then
    raise exception 'menu-import-pages-1: the demo session of demo-vvx0fm5ydtern2bsbc3epvd03q still exists — stop';
  end if;

  select count(*) into matched from public.demo_events
   where demo_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q' and event in ('build_ok', 'menu_viewed');
  if matched <> 2 or (select count(*) from public.demo_events where demo_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q') <> 2 then
    raise exception 'menu-import-pages-1: demo-vvx0fm5ydtern2bsbc3epvd03q does not have exactly its two events (build_ok, menu_viewed) — stop';
  end if;

  delete from public.demo_events where demo_id = 'demo-vvx0fm5ydtern2bsbc3epvd03q';
  get diagnostics removed = row_count;
  if removed <> 2 then
    raise exception 'menu-import-pages-1: expected to delete exactly 2 demo_events rows, deleted %', removed;
  end if;
end $$;

commit;
