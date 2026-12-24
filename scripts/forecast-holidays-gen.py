#!/usr/bin/env python3
# scripts/forecast-holidays-gen.py — forecast-ui-1 (24 December 2026). Writes lib/forecast/holidays-data.json: each country's NATIONAL public
# holidays (no regional ones) for the years below, from the python `holidays` package (MIT licence, offline data — no API is called). Run by
# hand in a throw-away virtualenv when the years need extending:
#   python3 -m venv /tmp/hol && /tmp/hol/bin/pip install holidays && /tmp/hol/bin/python scripts/forecast-holidays-gen.py
# Names are English where the package has an English translation, else the package's own language. Countries the package does not cover are
# left out (the forecast then records "no holiday known").
import json, os, sys
import holidays

YEARS = range(2025, 2029)
COUNTRIES = sys.argv[1].split(',') if len(sys.argv) > 1 else sorted(holidays.list_supported_countries().keys())
out = {}
for cc in COUNTRIES:
    try:
        cls = holidays.country_holidays
        try:
            h = cls(cc, years=YEARS, language='en_US')
        except Exception:
            h = cls(cc, years=YEARS)
    except Exception:
        continue
    days = {d.isoformat(): name for d, name in sorted(h.items())}
    if days:
        out[cc] = days
path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib', 'forecast', 'holidays-data.json')
with open(path, 'w', encoding='utf-8') as f:
    json.dump({'source': 'python holidays %s (MIT), national holidays only' % holidays.__version__, 'years': [min(YEARS), max(YEARS)], 'countries': out}, f, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    f.write('\n')
print('countries', len(out), 'bytes', os.path.getsize(path))
