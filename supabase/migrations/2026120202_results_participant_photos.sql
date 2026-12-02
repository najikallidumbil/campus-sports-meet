begin;

-- Expose participant photos in published meet_results for public result pages and team dashboards
create or replace view public.meet_results with (security_barrier=true) as
 select e.event_id, e.team_id, a.entry_id, a.place, a.points,
 coalesce((select jsonb_agg(jsonb_build_object(
   'name',s.name,
   'photo',coalesce(to_jsonb(s)->>'photo_url',to_jsonb(s)->>'profile_photo_url',to_jsonb(s)->>'image_link')
 ) order by s.name)
   from public.entry_members m join public.students s on s.id=m.student_id where m.entry_id=e.id),'[]'::jsonb) winners,
 e.group_label
 from public.awards a join public.entries e on e.id=a.entry_id;

revoke all on public.meet_results from public,anon,authenticated;
grant select on public.meet_results to anon,authenticated;

commit;
