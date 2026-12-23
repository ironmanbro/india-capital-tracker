-- An IPO anchor book's total was stored as if one named investor had put in all of it, which inflated that investor's totals.
-- The total stays in each summary. Old values, to undo: 2401 473.5, 2828 31.9, 3338 59.8, 3340 28, 3574 34.8, 3898 25, 3914 42.7,
-- 7077 256, 8461 9.4, 37709 267, 52682 15.5, 134366 48, 191251 171.4.
update public.events set amount_usd_m = null where id in (2401,2828,3338,3340,3574,3898,3914,7077,8461,37709,52682,134366,191251);
-- Announced or cleared, not yet closed (were 'completed').
update public.events set deal_stage = 'agreed' where id in (479,983,1194,6050,6243) and deal_stage = 'completed';
-- A 15-year national pledge (was 'agreed'); GQG was the seller (was 'entry').
update public.events set deal_stage = 'plan' where id = 196252;
update public.events set event_type = 'exit' where id = 185784;
-- Anchor amounts the story does not state (were 5.1, 6.8); a protest story that repeated October's IDBI deal amount (6008.9);
-- GQG's reported total, which the exchange's own trade rows already carry fund by fund (1350).
update public.events set amount_usd_m = null where id in (128339,141322,174222,128409);
-- Stage corrected from the headline ("completes", "invests in a raise"), and a second report of the same ADIA / IDFC FIRST Bank deal.
update public.events set deal_stage = 'completed' where id = 117358;
update public.events set deal_stage = 'agreed' where id = 114627;
update public.events set duplicate_of = 114627 where id = 195561;
-- GIP's own share, not the joint total with Grasim (was 238.6); whole anchor books and a whole fund (were 921.6, 74.1, 1000).
update public.events set amount_usd_m = 162.7 where id = 164600;
update public.events set amount_usd_m = null where id in (28,64,1260);
