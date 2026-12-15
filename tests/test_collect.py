import unittest
from datetime import date, datetime
from collect import parse_calendar, parse_hover, update, ZONE


class CalendarTest(unittest.TestCase):
    def test_partial_updates_do_not_relabel_old_prices(self):
        now = datetime(2026,12,15,tzinfo=ZONE)
        old = {"routes":{"SIN-HAN":{"2027-01-01":3250000}}, "asOf":"2026-12-14T01:00:00+08:00"}
        new = update(old, now, {"HAN-SIN":{"2027-01-01":2200000}}, {})
        self.assertEqual(new["updated"]["SIN-HAN"],old["asOf"])
        self.assertEqual(new["updated"]["HAN-SIN"],now.isoformat(timespec="seconds"))
        self.assertEqual(new["delayedRoutes"],["SIN-HAN"])
        self.assertEqual(new["routes"]["SIN-HAN"],old["routes"]["SIN-HAN"])

    def test_ignore_other_currencies_out_of_range_and_gaps(self):
        labels = ["Friday, January 8, 2027 , 2346077 Vietnamese dong",
                  "Friday, January 1, 2027 , 99 US dollars",
                  "Saturday, January 9, 2027",
                  "Monday, March 1, 2027 , 2900000 Vietnamese dong"]
        self.assertEqual(parse_calendar(labels,date(2026,12,15)),{"2027-01-08":2346077})

    def test_tooltip(self):
        self.assertEqual(parse_hover("2 days ago - ₫2,146,077",date(2026,12,15)),("2026-12-13",2146077))
        self.assertIsNone(parse_hover("35 days ago",date(2026,12,15)))

    def test_keep_actual_samples_over_backfill(self):
        now = datetime(2026,12,15,tzinfo=ZONE)
        old = {"history":{"HAN-SIN":{"2027-01-08":{"2026-12-14":2100000}}}}
        new = update(old,now,{"HAN-SIN":{"2027-01-08":2300000}},
                     {"HAN-SIN":{"2027-01-08":{"2026-12-14":2000000}}})
        self.assertEqual(new["history"]["HAN-SIN"]["2027-01-08"],
                         {"2026-12-14":2100000,"2026-12-15":2300000})
