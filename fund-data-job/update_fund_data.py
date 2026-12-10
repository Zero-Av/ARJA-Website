#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ARJA Investments website: daily mutual fund data update.

What it does, each time it runs:
  1. Downloads AMFI's file of the latest NAVs (every open-ended scheme of every fund house).
     If the file hasn't changed since the last run, it stops there: nothing to do.
  2. Keeps the Regular plan, Growth option of each scheme, grouped by SEBI category.
  3. Downloads AMFI's past NAVs for 1 month, 6 months, 1, 3 and 5 years ago and works out
     each fund's returns: absolute for 1 and 6 months, compounded yearly (CAGR) for 1 year
     and more. This is the same method AMFI uses.
  4. Adds expense ratio (TER), risk level (riskometer), benchmark and fund size (AUM)
     from AMFI's website. If AMFI's site is down, the last known values are kept.
  5. Checks the result and writes one file, funds.json, that the website's Fund Returns
     page reads. If anything looks wrong, the old file is left untouched.

It uses only Python's standard library (Python 3.6 or later), so nothing needs installing.
Setup on the hosting (cPanel cron job): see README.md in this folder.

Usage:
  python3 update_fund_data.py --out /home/USER/public_html/fund-data
  python3 update_fund_data.py --out ... --force    rebuild even if AMFI has nothing new
  python3 update_fund_data.py --out ... --quiet    print only problems (for cron e-mails)
"""

import argparse
import calendar
import csv
import datetime as dt
import gzip
import hashlib
import io
import json
import os
import re
import sys
import time
import traceback
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict

# --------------------------------------------------------------------------------------
# Settings
# --------------------------------------------------------------------------------------

NAV_ALL_URL = "https://portal.amfiindia.com/spages/NAVAll.txt"
# AMFI's scheme master (about 4 MB): every scheme code with its full plan and option name. Some fund
# houses leave NAVAll.txt's plan and option columns blank (Motilal Oswal, HSBC, Navi, UTI...); this
# names those rows, e.g. "Motilal Oswal Midcap Fund-Regular Plan-Growth Option".
SCHEME_MASTER_URL = "https://portal.amfiindia.com/DownloadSchemeData_Po.aspx?mf=0"
# tp=1: open-ended schemes only (a one-week window is about 4 MB).
NAV_HISTORY_URL = ("https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx"
                   "?tp=1&frmdt={start}&todt={end}")
# AMFI's Fund Performance page (amfiindia.com/otherdata/fund-performance) reads this.
PERFORMANCE_API = "https://www.amfiindia.com/gateway/pollingsebi/api/amfi/"
# AMFI's TER page (amfiindia.com/ter-of-mf-schemes), "download Excel" for every scheme.
TER_EXCEL_URL = ("https://www.amfiindia.com/api/populate-te-rdata-revised"
                 "?MF_ID=All&Month={month}&strCat=-1&strType=1&excel=true")

USER_AGENT = "Mozilla/5.0 (compatible; fund-data-updater/1.0)"
TIMEOUT_SECONDS = 180
RETRIES = 3

# Return periods: (key used in funds.json, label, months back). Under 12 months the
# return is absolute; 12 months and more it is compounded yearly (CAGR).
PERIODS = [
    ("1m", "1 month", 1),
    ("6m", "6 months", 6),
    ("1y", "1 year", 12),
    ("3y", "3 years", 36),
    ("5y", "5 years", 60),
]
# When the date N months back has no NAV (weekend, holiday), the NAV of the closest earlier
# day is used, looking back at most this many days (as AMFI does).
LOOKBACK_DAYS = 6

# A fund's NAV divided by its NAV at the start of the period must lie inside these limits.
# Anything outside is a data problem (a face-value change, a merger, a typing error at the
# fund house) rather than a real return, so that return is left blank and logged.
RATIO_LIMITS = {"1m": (0.6, 1.6), "6m": (0.4, 2.5), "1y": (0.3, 4.0),
                "3y": (0.15, 10.0), "5y": (0.12, 20.0)}

# Funds whose latest NAV is older than this (days before the most common NAV date) are left
# out: usually schemes that have closed or merged.
STALE_DAYS = 7

# Safety checks before replacing funds.json.
MIN_FUNDS = 800              # AMFI's file had about 2,000 regular growth funds in Dec 2026
MIN_SHARE_OF_LAST_RUN = 0.85  # fewer funds than 85% of the last run = something went wrong
MIN_SHARE_WITH_1M = 0.80      # most funds are older than a month, so most must have a 1M return
# Funds on AMFI's Fund Performance list (with a regular plan) that may be missing from ours before
# the job reports it as a problem. Two were expected in Dec 2026: LIC MF Unit Linked Insurance
# Scheme (IDCW only, no growth option) and UTI Master Equity Plan Unit Scheme (close-ended in
# AMFI's NAV file and scheme master, open-ended on the performance list).
MAX_MISSING_FROM_PERFORMANCE = 5

# SEBI categories. AMFI's file is moving schemes from the 2017 category names to the names
# in SEBI's circular of 26 February 2026 (for example "Low Duration" became "Ultra Short to
# Short Term"), so both appear for a while. Each rule maps AMFI's category text (lower case)
# to the group and category shown on the website, in this order. The first matching rule
# wins, so a more specific rule must come before a general one.
_EQ = r"^equity schemes? - "
_HY = r"^hybrid schemes? - "
_DEBT = r"^(?:debt schemes?|income/debt oriented schemes?) - "
CATEGORY_RULES = [
    # Exchange traded funds are bought on the stock exchange, not through a distributor.
    (r"exchange traded|\betfs?\b", None, None),
    (_EQ + r"large cap", "Equity", "Large Cap Fund"),
    (_EQ + r"large & mid cap", "Equity", "Large & Mid Cap Fund"),
    (_EQ + r"mid cap", "Equity", "Mid Cap Fund"),
    (_EQ + r"small cap", "Equity", "Small Cap Fund"),
    (_EQ + r"multi cap", "Equity", "Multi Cap Fund"),
    (_EQ + r"flexi cap", "Equity", "Flexi Cap Fund"),
    (_EQ + r"focused", "Equity", "Focused Fund"),
    (_EQ + r"value", "Equity", "Value Fund"),
    (_EQ + r"contra", "Equity", "Contra Fund"),
    (_EQ + r"dividend yield", "Equity", "Dividend Yield Fund"),
    (_EQ + r"elss", "Equity", "ELSS (Tax Saver) Fund"),
    # SEBI split "Sectoral/Thematic" into two categories; most schemes are not moved yet.
    (_EQ + r"(?:sectoral|thematic)", "Equity", "Sectoral and Thematic Fund"),
    (_HY + r"conservative hybrid", "Hybrid", "Conservative Hybrid Fund"),
    (_HY + r"balanced hybrid", "Hybrid", "Balanced Hybrid Fund"),
    (_HY + r"aggressive hybrid", "Hybrid", "Aggressive Hybrid Fund"),
    (_HY + r"(?:dynamic asset allocation|balanced advantage)", "Hybrid",
     "Balanced Advantage / Dynamic Asset Allocation Fund"),
    (_HY + r"multi asset", "Hybrid", "Multi Asset Allocation Fund"),
    (_HY + r"arbitrage", "Hybrid", "Arbitrage Fund"),
    (_HY + r"equity savings", "Hybrid", "Equity Savings Fund"),
    (_DEBT + r"overnight", "Debt", "Overnight Fund"),
    (_DEBT + r"liquid", "Debt", "Liquid Fund"),
    (_DEBT + r"(?:ultra short to short term|low duration)", "Debt", "Ultra Short to Short Term Fund"),
    (_DEBT + r"ultra short", "Debt", "Ultra Short Term Fund"),
    (_DEBT + r"money market", "Debt", "Money Market Fund"),
    (_DEBT + r"short (?:duration|term)", "Debt", "Short Term Fund"),
    (_DEBT + r"medium to long (?:duration|term)", "Debt", "Medium to Long Term Fund"),
    (_DEBT + r"medium (?:duration|term)", "Debt", "Medium Term Fund"),
    (_DEBT + r"long (?:duration|term)", "Debt", "Long Term Fund"),
    (_DEBT + r"dynamic (?:bond|term)", "Debt", "Dynamic Term Fund"),
    (_DEBT + r"corporate bond", "Debt", "Corporate Bond Fund"),
    (_DEBT + r"credit risk", "Debt", "Credit Risk Fund"),
    (_DEBT + r"banking and psu", "Debt", "Banking and PSU Debt Fund"),
    (_DEBT + r"(?:gilt fund with 10 year|10-year constant)", "Debt", "10-year Constant Maturity Gilt Fund"),
    (_DEBT + r"gilt", "Debt", "Gilt Fund"),
    (_DEBT + r"(?:floater|floating)", "Debt", "Floating Interest Rate Fund"),
    (_DEBT + r"sectoral", "Debt", "Sectoral Debt Fund"),
    # Index funds tracking equity, debt and hybrid indices are listed together until AMFI
    # has moved every scheme to the new split; searching by index name compares like with like.
    (r"index funds?", "Index funds and fund of funds", "Index Funds"),
    (r"fof domestic|fund of funds scheme \(domestic\)", "Index funds and fund of funds",
     "Fund of Funds (Domestic)"),
    (r"fof overseas|investing overseas", "Index funds and fund of funds", "Fund of Funds (Overseas)"),
    (r"retirement", "Solution oriented", "Retirement Fund"),
    (r"children", "Solution oriented", "Children's Fund"),
    (r"^life cycle", "Life cycle", "Life Cycle Fund"),
]
GROUP_ORDER = ["Equity", "Hybrid", "Debt", "Index funds and fund of funds",
               "Solution oriented", "Life cycle", "Other"]

MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
IST = dt.timezone(dt.timedelta(hours=5, minutes=30))

# --------------------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------------------

LOG_FILE = None
QUIET = False
PROBLEMS = []  # warnings and errors, printed even with --quiet


def log(message, problem=False):
    line = "%s  %s" % (dt.datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S"), message)
    if problem:
        PROBLEMS.append(line)
    if not QUIET or problem:
        print(line)
        sys.stdout.flush()
    if LOG_FILE:
        with io.open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(line + "\n")


def trim_log(path, max_bytes=1000000, keep_bytes=500000):
    """Keep the log file small: when it passes 1 MB, keep only its last 500 KB."""
    try:
        if os.path.getsize(path) > max_bytes:
            with io.open(path, "rb") as f:
                f.seek(-keep_bytes, os.SEEK_END)
                tail = f.read()
            with io.open(path, "wb") as f:
                f.write(tail[tail.find(b"\n") + 1:])
    except OSError:
        pass


def fetch(url, json_payload=None, headers=None, info=None):
    """Download a URL (POST JSON when a payload is given), trying up to RETRIES times.
    With If-None-Match / If-Modified-Since headers, returns None when the file is unchanged
    (the server then sends nothing). Response headers are copied into `info` if given."""
    all_headers = {"User-Agent": USER_AGENT, "Accept": "*/*", "Accept-Encoding": "gzip"}
    all_headers.update(headers or {})
    data = None
    if json_payload is not None:
        data = json.dumps(json_payload).encode("utf-8")
        all_headers["Content-Type"] = "application/json"
    last_error = None
    for attempt in range(1, RETRIES + 1):
        try:
            request = urllib.request.Request(url, data=data, headers=all_headers)
            with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
                body = response.read()
                if (response.headers.get("Content-Encoding") or "").lower() == "gzip":
                    body = gzip.decompress(body)
                if info is not None:
                    info.update(dict(response.headers.items()))
                return body
        except urllib.error.HTTPError as error:
            if error.code == 304:
                return None
            last_error = error
        except (urllib.error.URLError, OSError, ValueError, EOFError) as error:
            last_error = error
        if attempt < RETRIES:
            time.sleep(15 * attempt)
    raise RuntimeError("Could not download %s (%s)" % (url, last_error))


def parse_amfi_date(text):
    """'08-Dec-2026' -> date(2026, 12, 8); None if it isn't a date."""
    m = re.match(r"^\s*(\d{1,2})-([A-Za-z]{3})-(\d{4})\s*$", text or "")
    if not m:
        return None
    try:
        return dt.date(int(m.group(3)), MONTHS.index(m.group(2).title()) + 1, int(m.group(1)))
    except ValueError:
        return None


def amfi_date(d):
    """date(2026, 12, 8) -> '08-Dec-2026' (the format AMFI's URLs use)."""
    return "%02d-%s-%04d" % (d.day, MONTHS[d.month - 1], d.year)


def months_back(d, months):
    """The same day N months earlier; 31 March minus 1 month is 28/29 February."""
    index = d.year * 12 + (d.month - 1) - months
    year, month = index // 12, index % 12 + 1
    return dt.date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def parse_number(text):
    try:
        value = float(str(text).replace(",", "").strip())
    except ValueError:
        return None
    return value if value > 0 else None


def tidy(text):
    """Collapse spaces and straighten curly apostrophes."""
    return re.sub(r"\s+", " ", (text or "").replace("’", "'").replace("‘", "'")).strip()


def name_key(text):
    """Loose key for matching a scheme name across AMFI's files ('&' = 'and', no punctuation)."""
    text = tidy(text).lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "", text)


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower().replace("&", "and")).strip("-")


def sha256_file(path):
    digest = hashlib.sha256()
    with io.open(path, "rb") as f:
        for block in iter(lambda: f.read(65536), b""):
            digest.update(block)
    return digest.hexdigest()


def read_json(path, default=None):
    try:
        with io.open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def write_atomic(path, data_bytes):
    """Write to a temporary file, then rename: readers never see a half-written file."""
    temp = path + ".tmp"
    with io.open(temp, "wb") as f:
        f.write(data_bytes)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temp, path)


# --------------------------------------------------------------------------------------
# Step 1-2: latest NAVs
# --------------------------------------------------------------------------------------

def map_category(raw):
    """AMFI category text -> (group, name); (None, None) for ETFs; ('Other', text) if unknown."""
    text = tidy(raw).lower()
    for pattern, group, name in CATEGORY_RULES:
        if re.search(pattern, text):
            return group, name
    return "Other", tidy(raw.split(" - ", 1)[-1])


# The growth option goes by several names: "Growth", "Growth Option", "Cumulative" (ICICI Prudential).
GROWTH_OPTION = re.compile(r"\b(?:growth|cumulative|accumulation)\b", re.I)
# Options that are not the growth option: pay-outs (IDCW, often only named by how often they pay),
# bonus units, side pockets ("SG 1 Regular Growth"), closed plans ("Defunct Growth") and the special
# plans for unclaimed redemptions, which share the fund's name but nobody invests in.
# (Old retail or institutional growth plans are sorted out later by resolve_same_names: for some
# funds, such as Franklin India Liquid Fund, the "Super Institutional" plan is the current one.)
NOT_GROWTH_OPTION = re.compile(
    r"idcw|dividend|bonus|pay-?out|reinvest|unclaimed|investor education|defunct|segregat|\bsg ?\d|"
    r"\b(?:daily|weekly|fortnightly|monthly|quarterly|half[- ]?yearly|annual|periodic)\b", re.I)
# Some schemes that once split off a side pocket carry a note in their name, e.g. "Nippon India
# Credit Risk Fund (Existing Number of Segregated Portfolios - 1)". The scheme itself is an ordinary
# fund: the note is dropped from its name. The side pockets themselves are named differently
# ("UTI - Credit Risk Fund (Segregated - 06032020)") and are left out.
SEGREGATED_NOTE = re.compile(
    r"\s*\(\s*(?:existing\s+)?(?:number|no\.?)\s+of\s+segregated\s+portfolios?\b[^)]*\)"
    r"|\s*\(\s*the\s+scheme\s+has\s+\d+\s+segregated\s+portfolios?\s*\)", re.I)


def plan_and_option(nav_name, scheme_name):
    """The plan and option part of a scheme master name: 'Motilal Oswal Midcap Fund-Regular
    Plan-Growth Option' -> '-Regular Plan-Growth Option' (the fund's own name could contain
    words like 'Dividend' or 'Monthly')."""
    if nav_name.lower().startswith(scheme_name.lower()):
        return nav_name[len(scheme_name):]
    return nav_name


def is_regular_growth(plan, option, name, master_label=None):
    """Is this NAVAll.txt row the regular plan, growth option of a scheme?
    plan, option: NAVAll's plan and option columns ('Regular Plan', 'Growth Option').
    master_label: the plan and option as AMFI's scheme master names them ('-Regular Plan-Growth
    Option'), used where NAVAll leaves a column blank."""
    plan, option, label = plan.lower(), option.lower(), (master_label or "").lower()
    if "direct" in plan or "direct" in option:
        return False
    if plan:
        if "regular" not in plan:
            return False
    elif not label or "direct" in label:
        return False  # no plan named here or in the scheme master, or the master says direct
    if not option:
        # Named by the scheme master ('- Regular Growth'). A regular plan with no option named
        # anywhere (Tata Nifty 50 Index Fund) has only the growth option.
        option = label
        if NOT_GROWTH_OPTION.search(option):
            return False
    elif NOT_GROWTH_OPTION.search(option) or not GROWTH_OPTION.search(option):
        return False
    # Segregated portfolios are side pockets of a scheme, not funds anyone can buy.
    if re.search(r"segregat|unclaimed", SEGREGATED_NOTE.sub("", name), re.I):
        return False
    return True


# Fund names in AMFI's file sometimes end in the old name, e.g. "Sundaram Large Cap Fund
# ( Formerly Know as Sundaram Blue Chip Fund)". The website shows the old name smaller.
FORMER_NAME = re.compile(r"\s*\(\s*(?:formerly|erstwhile|earlier|previously)\b"
                         r"(?:\s+known|\s+know)?(?:\s+as)?\s*(.*)$", re.I)
ACRONYMS = set("AMC BFSI BSE CPSE CRISIL DSP ELSS ESG ETF FOF FMCG HDFC HSBC IBX ICICI IDCW II "
               "III ITI JM LIC MNC NJ NSE PGIM PPFAS PSU SBI SDL TRI US USA UTI".split())
SMALL_WORDS = set("a an and as at for in of on or the to with".split())
BRAND_SPELLING = {"BNP": "BNP", "TRUSTMF": "TRUSTMF", "ALPHAGREP": "AlphaGrep", "ONE": "ONE"}


def split_name(raw):
    """'X Fund (Formerly Known as Y Fund)' -> ('X Fund', 'Y Fund'); all-capital names tidied;
    a note about segregated portfolios dropped."""
    name, former = SEGREGATED_NOTE.sub("", tidy(raw)).strip(), None
    m = FORMER_NAME.search(name)
    if m:
        name, former = name[:m.start()].strip(), m.group(1).strip()
        if former.count(")") > former.count("("):
            former = former[:former.rfind(")")].strip()
    def soften(text):
        if not text or re.search(r"[a-z]", text):
            return text
        words = []
        for i, w in enumerate(text.split()):
            if w in ACRONYMS:
                words.append(w)
            elif w in BRAND_SPELLING and (w != "ONE" or words[-1:] == ["360"]):
                words.append(BRAND_SPELLING[w])  # "ONE" only in "360 ONE"
            elif re.match(r"^[A-Z]+'S$", w):
                words.append(w.capitalize())  # CHILDREN'S -> Children's
            elif not w.isalpha():
                words.append(w)
            elif i and w.lower() in SMALL_WORDS:
                words.append(w.lower())
            else:
                words.append(w.title())
        return " ".join(words)
    return soften(name), soften(former) or None


def fetch_scheme_master(cache_dir):
    """{scheme code: plan and option name} from AMFI's scheme master (cached for the day)."""
    path = os.path.join(cache_dir, "scheme-master_%s.csv.gz" % dt.datetime.now(IST).date().isoformat())
    if os.path.exists(path):
        with gzip.open(path, "rb") as f:
            body = f.read()
    else:
        body = fetch(SCHEME_MASTER_URL)
        with gzip.open(path + ".tmp", "wb") as f:
            f.write(body)
        os.replace(path + ".tmp", path)
    rows = csv.reader(io.StringIO(body.decode("utf-8-sig", "replace")))
    header = [h.strip().lower() for h in next(rows, [])]
    col_code, col_scheme, col_nav = header.index("code"), header.index("scheme name"), header.index("scheme nav name")
    labels = {}
    for row in rows:
        if len(row) > max(col_code, col_scheme, col_nav):
            labels[row[col_code].strip()] = plan_and_option(tidy(row[col_nav]), tidy(row[col_scheme]))
    if len(labels) < 1000:
        raise RuntimeError("AMFI's scheme master came back almost empty")
    return labels


def parse_nav_all(text, master=None):
    """Return the open-ended regular growth funds in AMFI's NAVAll.txt. master: {scheme code:
    plan and option name} from AMFI's scheme master, for rows that leave those columns blank."""
    master = master or {}
    funds = []
    scheme_type = category = amc = None
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith("Scheme Code"):
            continue
        if ";" not in line:
            header = re.match(r"^(.*?Schemes?)\s*\((.*)\)\s*$", line)
            if header:
                scheme_type, category = header.group(1).lower(), header.group(2)
            else:
                amc = tidy(line)
            continue
        if not scheme_type or not scheme_type.startswith("open ended"):
            continue  # close-ended and interval schemes can't be bought every day
        parts = [p.strip() for p in line.split(";")]
        if len(parts) < 8:
            continue
        code, plan, option = parts[0], parts[-4], parts[-3]
        raw_name = ";".join(parts[3:-4])
        nav, date = parse_number(parts[-2]), parse_amfi_date(parts[-1])
        if not (code.isdigit() and nav and date and is_regular_growth(plan, option, raw_name, master.get(code))):
            continue
        group, cat_name = map_category(category)
        if group is None:
            continue
        name, former = split_name(raw_name)
        funds.append({"code": code, "name": name, "former": former, "amc": amc, "group": group,
                      "category": cat_name, "amfiCategory": tidy(category), "nav": nav, "date": date})
    by_code = {}  # a scheme code listed twice keeps its latest row
    for fund in funds:
        if fund["code"] not in by_code or fund["date"] > by_code[fund["code"]]["date"]:
            by_code[fund["code"]] = fund
    return list(by_code.values())


def resolve_same_names(funds, previous):
    """Some funds still list an old plan under the same name and option (SBI Gilt Fund has
    three 'Regular Plan - Growth' rows). AMFI's Fund Performance list has one row per fund,
    so the row whose NAV matches it is the fund investors buy today; the others are dropped.
    Without that list, last run's choice is kept; failing that, all rows stay."""
    previous_codes = set(f["code"] for f in (previous or {}).get("funds", []))
    groups = defaultdict(list)
    for fund in funds:
        groups[(fund["amc"], name_key(fund["name"]))].append(fund)
    keep = []
    for members in groups.values():
        if len(members) == 1:
            keep.extend(members)
            continue
        matched = [f for f in members if f.get("navGap") is not None]
        if matched:
            keep.append(min(matched, key=lambda f: f["navGap"]))
            continue
        known = [f for f in members if f["code"] in previous_codes]
        chosen = known or members
        if len(chosen) > 1:
            for fund in chosen:
                fund["duplicateName"] = True
        keep.extend(chosen)
    return keep


# --------------------------------------------------------------------------------------
# Step 3: returns from past NAVs
# --------------------------------------------------------------------------------------

def history_window(start, end, cache_dir):
    """All open-ended schemes' NAVs from start to end (cached for the day)."""
    path = os.path.join(cache_dir, "nav-history_%s_%s.txt.gz" % (start.isoformat(), end.isoformat()))
    if os.path.exists(path):
        with gzip.open(path, "rb") as f:
            return f.read().decode("utf-8", "replace")
    url = NAV_HISTORY_URL.format(start=amfi_date(start), end=amfi_date(end))
    body = fetch(url)
    text = body.decode("utf-8", "replace")
    if text.count(";") < 1000:
        raise RuntimeError("AMFI's NAV history for %s to %s came back almost empty" % (start, end))
    with gzip.open(path + ".tmp", "wb") as f:
        f.write(body)
    os.replace(path + ".tmp", path)
    return text


def parse_history(text, wanted_codes):
    """{scheme code: [(date, nav), ...] sorted by date} for the wanted codes only."""
    history = defaultdict(list)
    for line in text.splitlines():
        parts = line.split(";")
        if len(parts) < 8 or parts[0].strip() not in wanted_codes:
            continue
        nav, date = parse_number(parts[-2]), parse_amfi_date(parts[-1].strip())
        if nav and date:
            history[parts[0].strip()].append((date, nav))
    for values in history.values():
        values.sort()
    return history


def nav_on_or_before(values, target):
    """Latest (date, nav) on or before target, no more than LOOKBACK_DAYS earlier."""
    earliest = target - dt.timedelta(days=LOOKBACK_DAYS)
    found = None
    for date, nav in values:
        if date > target:
            break
        if date >= earliest:
            found = (date, nav)
    return found


def add_returns(funds, cache_dir):
    wanted = set(f["code"] for f in funds)
    end_dates = sorted(set(f["date"] for f in funds))
    rejected = []
    for key, _label, months in PERIODS:
        targets = [months_back(d, months) for d in end_dates]
        start = min(targets) - dt.timedelta(days=LOOKBACK_DAYS)
        end = max(targets)
        history = parse_history(history_window(start, end, cache_dir), wanted)
        low, high = RATIO_LIMITS[key]
        found = 0
        for fund in funds:
            target = months_back(fund["date"], months)
            start_point = nav_on_or_before(history.get(fund["code"], []), target)
            value = None
            if start_point:
                ratio = fund["nav"] / start_point[1]
                if not low <= ratio <= high:
                    rejected.append("%s %s (%s): NAV %s on %s vs %s on %s" % (
                        key, fund["name"], fund["code"], fund["nav"], fund["date"],
                        start_point[1], start_point[0]))
                elif months < 12:
                    value = (ratio - 1) * 100
                else:
                    days = (fund["date"] - target).days
                    value = (ratio ** (365.0 / days) - 1) * 100
            fund.setdefault("returns", {})[key] = None if value is None else round(value, 2)
            found += value is not None
        log("  %-2s return: %d of %d funds (NAVs from %s to %s)" % (key, found, len(funds), start, end))
    for line in rejected:
        log("  Return left blank, NAV jump looks like a data problem: " + line)


# --------------------------------------------------------------------------------------
# Step 4: expense ratio, risk level, benchmark, fund size
# --------------------------------------------------------------------------------------

def fetch_performance():
    """AMFI Fund Performance data for every open-ended sub-category."""
    def post(endpoint, payload):
        answer = json.loads(fetch(PERFORMANCE_API + endpoint, payload).decode("utf-8"))
        if answer.get("validationMsg") != "SUCCESS":
            raise RuntimeError("AMFI performance API %s said %r" % (endpoint, answer.get("errorMsgs")))
        return answer.get("data")

    filters = post("fundperformancefilters", "")
    report_date = filters["reportDate"]
    open_ended = [t["id"] for t in filters["maturityTypeList"] if "open" in t["name"].lower()][0]
    rows = []
    for category in filters["investmentTypeList"]:
        for sub in post("getsubcategory", {"category": category["id"]}) or []:
            data = post("fundperformance", {
                "maturityType": open_ended, "category": category["id"],
                "subCategory": sub["id"], "mfid": 0, "reportDate": report_date})
            for row in data or []:
                row["_subCategory"] = sub.get("name") or ""
                rows.append(row)
            time.sleep(0.3)  # be gentle with AMFI's server
    return parse_amfi_date(report_date), rows


def read_xlsx(body):
    """Rows of the first sheet of an .xlsx file, as lists of strings (standard library only)."""
    ns = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    book = zipfile.ZipFile(io.BytesIO(body))
    shared = []
    if "xl/sharedStrings.xml" in book.namelist():
        for item in ET.fromstring(book.read("xl/sharedStrings.xml")).iter(ns + "si"):
            shared.append("".join(t.text or "" for t in item.iter(ns + "t")))
    sheet = [n for n in book.namelist() if n.startswith("xl/worksheets/sheet")][0]
    rows = []
    for row in ET.fromstring(book.read(sheet)).iter(ns + "row"):
        cells = []
        for cell in row.iter(ns + "c"):
            ref = re.match(r"([A-Z]+)", cell.get("r") or "")
            if ref:  # keep columns in place when empty cells are left out
                column = 0
                for ch in ref.group(1):
                    column = column * 26 + ord(ch) - 64
                while len(cells) < column - 1:
                    cells.append("")
            value = cell.find(ns + "v")
            kind = cell.get("t")
            if kind == "s" and value is not None:
                cells.append(shared[int(value.text)])
            elif kind == "inlineStr":
                cells.append("".join(t.text or "" for t in cell.iter(ns + "t")))
            else:
                cells.append(value.text if value is not None and value.text else "")
        rows.append(cells)
    return rows


def excel_date(text):
    """An Excel day number (46357) or a written date -> date."""
    try:
        return dt.date(1899, 12, 30) + dt.timedelta(days=int(float(text)))
    except (TypeError, ValueError):
        pass
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return dt.datetime.strptime(str(text)[:10], fmt).date()
        except ValueError:
            continue
    return parse_amfi_date(text)


def fetch_ter(nav_date):
    """{scheme name key: (TER date, regular plan total TER %)} from AMFI's TER Excel."""
    for month_start in (nav_date.replace(day=1), months_back(nav_date.replace(day=1), 1)):
        rows = read_xlsx(fetch(TER_EXCEL_URL.format(month="%02d-%04d" % (month_start.month, month_start.year))))
        if len(rows) > 1:
            break
    header = [h.strip().lower() for h in rows[0]]
    col_name = header.index("scheme name")
    col_date = header.index("ter date")
    col_ter = [i for i, h in enumerate(header) if h.startswith("regular") and "total ter" in h][0]
    latest = {}
    for row in rows[1:]:
        if len(row) <= max(col_name, col_date, col_ter):
            continue
        date, ter = excel_date(row[col_date]), parse_number(row[col_ter])
        key = name_key(split_name(row[col_name])[0])
        if date and ter is not None and (key not in latest or date >= latest[key][0]):
            latest[key] = (date, ter)
    return latest


def add_extras(funds, previous):
    """Add TER, risk level, benchmark and AUM. Keeps last run's values if AMFI's site fails."""
    old = {f["code"]: f for f in (previous or {}).get("funds", [])}
    old_info = (previous or {}).get("extras", {})
    extras = {"performanceDate": None, "terDate": None}

    try:
        report_date, rows = fetch_performance()
        by_name = defaultdict(list)
        by_nav = defaultdict(list)
        for row in rows:
            by_name[name_key(split_name(row.get("schemeName") or "")[0])].append(row)
            if isinstance(row.get("navRegular"), (int, float)):
                by_nav[(parse_amfi_date(row.get("navDate")), round(row["navRegular"], 4))].append(row)

        def first_word(text):
            return (re.findall(r"[a-z0-9]+", (text or "").lower()) or [""])[0]

        matched = 0
        checks = []
        replaced = []
        for fund in funds:
            candidates = by_name.get(name_key(fund["name"]), [])
            # The NAV on the same day tells apart funds (and old plans) that share a name.
            same_day = [r for r in candidates if parse_amfi_date(r.get("navDate")) == fund["date"]
                        and isinstance(r.get("navRegular"), (int, float))]
            row = None
            if same_day:
                best = min(same_day, key=lambda r: abs(r["navRegular"] - fund["nav"]))
                gap = abs(best["navRegular"] - fund["nav"])
                if gap <= 0.0005 * fund["nav"]:
                    row, fund["navGap"] = best, gap
            elif len(candidates) == 1:
                row = candidates[0]  # AMFI's figures are a day older; the name alone matches
            else:
                # Names that differ slightly ("Quant Liquid Plan" for "Quant Liquid Fund", typos):
                # the exact NAV on the same day from the same fund house identifies the fund.
                same_nav = [r for r in by_nav.get((fund["date"], round(fund["nav"], 4)), [])
                            if first_word(r.get("schemeName")) == first_word(fund["name"])]
                if len(same_nav) == 1:
                    row, fund["navGap"] = same_nav[0], 0.0
            if row is None:
                continue
            matched += 1
            fund["risk"] = tidy(row.get("riskometerScheme")) or None
            fund["benchmark"] = tidy(row.get("benchmark")) or None
            aum = row.get("dailyAUM")
            fund["aum"] = round(aum, 2) if isinstance(aum, (int, float)) and aum > 0 else None
            if "navGap" not in fund:
                continue
            # Same day: compare our 1, 3 and 5 year returns with AMFI's published ones. AMFI
            # adjusts for face-value changes and scheme mergers, which a plain NAV series
            # can't show, so where the two differ AMFI's figure is used.
            for key, field in (("1y", "return1YearRegular"), ("3y", "return3YearRegular"),
                               ("5y", "return5YearRegular")):
                ours, theirs = fund["returns"].get(key), row.get(field)
                if not isinstance(theirs, (int, float)):
                    continue
                if ours is not None:
                    checks.append(abs(ours - theirs))
                if ours is None or abs(ours - theirs) > 0.05:
                    replaced.append("%s %s: ours %s, AMFI %.2f" % (
                        fund["name"], key, "blank" if ours is None else "%.2f" % ours, theirs))
                    fund["returns"][key] = round(theirs, 2)
        extras["performanceDate"] = report_date.isoformat() if report_date else None
        log("  Risk level, benchmark, fund size: %d of %d funds matched (AMFI data of %s)"
            % (matched, len(funds), report_date))
        if checks:
            close = sum(1 for c in checks if c <= 0.05)
            log("  Cross-check with AMFI's published 1, 3 and 5 year returns: %d of %d within "
                "0.05 percentage points" % (close, len(checks)))
            if close < 0.9 * len(checks):
                log("Our returns differ from AMFI's for more than 10% of funds. Check the "
                    "calculation before trusting this update.", problem=True)
        for line in replaced:
            log("    AMFI's figure used: " + line)

        # The other way round: funds with a regular plan on AMFI's list that ours lacks. A few are
        # expected (a scheme with no growth option, one AMFI's NAV file calls close-ended); more
        # mean AMFI or a fund house changed how plans or options are written in NAVAll.txt, and
        # is_regular_growth needs a look.
        have_names = set(name_key(f["name"]) for f in funds)
        have_navs = set(round(f["nav"], 4) for f in funds)
        missing = sorted(tidy(r.get("schemeName")) for r in rows
                         if isinstance(r.get("navRegular"), (int, float))
                         and not re.search(r"\betfs?\b", "%s %s" % (r.get("_subCategory"), r.get("schemeName")), re.I)
                         and name_key(split_name(r.get("schemeName") or "")[0]) not in have_names
                         and round(r["navRegular"], 4) not in have_navs)
        if missing:
            log("  On AMFI's Fund Performance list with a regular plan but not in ours: %d (%s)"
                % (len(missing), "; ".join(missing[:15]) + ("..." if len(missing) > 15 else "")),
                problem=len(missing) > MAX_MISSING_FROM_PERFORMANCE)
    except Exception as error:  # the page still works without these details
        log("Could not read AMFI's fund performance data (%s); kept the last known risk level, "
            "benchmark and fund size." % error, problem=True)
        for fund in funds:
            for field in ("risk", "benchmark", "aum"):
                fund[field] = old.get(fund["code"], {}).get(field)
        extras["performanceDate"] = old_info.get("performanceDate")

    try:
        ter = fetch_ter(max(f["date"] for f in funds))
        matched = 0
        newest = None
        for fund in funds:
            found = ter.get(name_key(fund["name"]))
            fund["ter"] = found[1] if found else None
            if found:
                matched += 1
                newest = max(newest or found[0], found[0])
        extras["terDate"] = newest.isoformat() if newest else None
        log("  Expense ratio: %d of %d funds matched (AMFI TER of %s)" % (matched, len(funds), newest))
    except Exception as error:
        log("Could not read AMFI's expense ratio file (%s); kept the last known values." % error,
            problem=True)
        for fund in funds:
            fund["ter"] = old.get(fund["code"], {}).get("ter")
        extras["terDate"] = old_info.get("terDate")
    return extras


# --------------------------------------------------------------------------------------
# Step 5: check and write funds.json
# --------------------------------------------------------------------------------------

def build_output(funds, nav_date, extras):
    categories = []
    for _pattern, group, name in CATEGORY_RULES:
        if group and (group, name) not in categories:
            categories.append((group, name))
    for fund in funds:  # categories added under "Other" for unrecognised AMFI text
        if (fund["group"], fund["category"]) not in categories:
            categories.append((fund["group"], fund["category"]))
    counts = Counter((f["group"], f["category"]) for f in funds)
    categories = [c for c in categories if counts[c]]
    categories.sort(key=lambda c: GROUP_ORDER.index(c[0]) if c[0] in GROUP_ORDER else len(GROUP_ORDER))
    cat_index = {c: i for i, c in enumerate(categories)}

    def short_amc(name):
        return re.sub(r"\s*mutual fund\s*", " ", name, flags=re.I).strip()

    amcs = sorted(set(f["amc"] for f in funds), key=lambda a: short_amc(a).lower())
    amc_index = {a: i for i, a in enumerate(amcs)}

    rows = []
    for fund in sorted(funds, key=lambda f: (cat_index[(f["group"], f["category"])], f["name"].lower())):
        row = {
            "code": fund["code"],
            "name": fund["name"],
            "amc": amc_index[fund["amc"]],
            "cat": cat_index[(fund["group"], fund["category"])],
            "nav": fund["nav"],
            "date": fund["date"].isoformat(),
            "ret": [fund["returns"].get(key) for key, _label, _m in PERIODS],
            "ter": fund.get("ter"),
            "risk": fund.get("risk"),
            "benchmark": fund.get("benchmark"),
            "aum": fund.get("aum"),
        }
        if fund.get("former"):
            row["was"] = fund["former"]
        if fund.get("duplicateName"):
            row["dup"] = True  # the page shows the scheme code to tell these apart
        rows.append(row)

    return {
        "version": 1,
        "navDate": nav_date.isoformat(),
        "updatedAt": dt.datetime.now(IST).replace(microsecond=0).isoformat(),
        "source": "AMFI (amfiindia.com)",
        "plan": "Regular plan, growth option",
        "periods": [{"key": k, "label": label, "annualised": m >= 12} for k, label, m in PERIODS],
        "extras": extras,
        "categories": [{"id": slug(n), "group": g, "name": n, "count": counts[(g, n)]}
                       for g, n in categories],
        "amcs": [short_amc(a) for a in amcs],
        "funds": rows,
    }


def check_output(funds, nav_date, state, force):
    """Refuse to publish data that looks broken; the old funds.json stays in place."""
    problems = []
    if len(funds) < MIN_FUNDS:
        problems.append("only %d funds (at least %d expected)" % (len(funds), MIN_FUNDS))
    last_count = state.get("funds") or 0
    if last_count and len(funds) < MIN_SHARE_OF_LAST_RUN * last_count:
        problems.append("%d funds, down from %d last time" % (len(funds), last_count))
    with_1m = sum(1 for f in funds if f["returns"].get("1m") is not None)
    if with_1m < MIN_SHARE_WITH_1M * len(funds):
        problems.append("only %d of %d funds have a 1 month return" % (with_1m, len(funds)))
    last_date = state.get("navDate")
    if last_date and nav_date.isoformat() < last_date:
        problems.append("NAV date %s is older than last time (%s)" % (nav_date, last_date))
    if problems and not force:
        raise RuntimeError("Data looks wrong, funds.json not changed: " + "; ".join(problems))
    for problem in problems:
        log("Warning (written anyway because of --force): " + problem, problem=True)


# --------------------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------------------

def run(out_dir, work_dir, force):
    cache_dir = os.path.join(work_dir, "cache")
    for folder in (out_dir, work_dir, cache_dir):
        if not os.path.isdir(folder):
            os.makedirs(folder)
    out_file = os.path.join(out_dir, "funds.json")
    state_file = os.path.join(work_dir, "state.json")
    state = read_json(state_file, {}) or {}

    # funds.json must still be the file this script wrote last (not missing, not replaced by an
    # upload); otherwise rebuild it even if AMFI has nothing new.
    output_ok = os.path.exists(out_file) and sha256_file(out_file) == state.get("outputSha")
    up_to_date = "No new NAVs since the last update (NAV date %s). Nothing to do." % state.get("navDate")
    conditional = {}
    if output_ok and not force:
        # AMFI's server answers "not modified" (and sends nothing) when the file is unchanged,
        # so a check costs about 1 KB instead of 1.5 MB. (Only the date is sent: AMFI's
        # servers give the same file different ETags.)
        if state.get("navAllModified"):
            conditional["If-Modified-Since"] = state["navAllModified"]
    log("Checking AMFI for new NAVs")
    info = {}
    nav_all = fetch(NAV_ALL_URL, headers=conditional, info=info)
    if nav_all is None:
        log(up_to_date)
        return
    nav_all_sha = hashlib.sha256(nav_all).hexdigest()
    if not force and output_ok and nav_all_sha == state.get("navAllSha"):
        state["navAllModified"] = info.get("Last-Modified")
        write_atomic(state_file, json.dumps(state, indent=2).encode("utf-8"))
        log(up_to_date)
        return

    try:
        master = fetch_scheme_master(cache_dir)
    except Exception as error:  # only funds listed without a plan or option need it
        master = {}
        log("Could not read AMFI's scheme master (%s); funds that AMFI's NAV file lists without a "
            "plan or option are left out this time." % error, problem=True)
    funds = parse_nav_all(nav_all.decode("utf-8-sig", "replace"), master)
    if not funds:
        raise RuntimeError("AMFI's NAV file had no funds in it")
    nav_date = Counter(f["date"] for f in funds).most_common(1)[0][0]
    funds = [f for f in funds if nav_date - dt.timedelta(days=STALE_DAYS) <= f["date"] <= nav_date]
    log("NAV date %s: %d regular growth funds from %d fund houses"
        % (nav_date, len(funds), len(set(f["amc"] for f in funds))))
    for category_text, count in Counter(f["amfiCategory"] for f in funds if f["group"] == "Other").items():
        log("AMFI category not recognised, shown under 'Other': %r (%d funds). Add a rule for it "
            "to CATEGORY_RULES." % (category_text, count), problem=True)

    log("Working out returns from AMFI's past NAVs")
    add_returns(funds, cache_dir)

    log("Adding expense ratio, risk level, benchmark and fund size")
    previous = read_json(out_file)
    extras = add_extras(funds, previous)
    before = len(funds)
    funds = resolve_same_names(funds, previous)
    if before > len(funds):
        log("  Left out %d old plans listed under a current fund's name" % (before - len(funds)))
    check_output(funds, nav_date, state, force)

    output = build_output(funds, nav_date, extras)
    data = json.dumps(output, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    write_atomic(out_file, data)
    state.pop("navAllEtag", None)
    state.update({"navAllSha": nav_all_sha,
                  "navAllModified": info.get("Last-Modified"), "navDate": nav_date.isoformat(),
                  "funds": len(funds), "outputSha": hashlib.sha256(data).hexdigest(),
                  "updatedAt": output["updatedAt"]})
    write_atomic(state_file, json.dumps(state, indent=2).encode("utf-8"))
    log("Wrote %s (%d KB, %d funds in %d categories)" % (
        out_file, len(data) // 1024, len(funds), len(output["categories"])))

    # Past NAV downloads are only reused on the same day; remove older ones.
    for name in os.listdir(cache_dir):
        path = os.path.join(cache_dir, name)
        if time.time() - os.path.getmtime(path) > 3 * 86400:
            os.remove(path)


def main():
    global LOG_FILE, QUIET
    here = os.path.dirname(os.path.abspath(__file__))
    parser = argparse.ArgumentParser(description="Update the website's mutual fund data from AMFI.")
    parser.add_argument("--out", default=os.path.join(here, "output"),
                        help="folder the website reads funds.json from, e.g. ~/public_html/fund-data")
    parser.add_argument("--work", default=os.path.join(here, "work"),
                        help="folder for this script's log, state and download cache "
                             "(keep it outside public_html)")
    parser.add_argument("--force", action="store_true",
                        help="rebuild even if AMFI has nothing new, and write even if the checks fail")
    parser.add_argument("--quiet", action="store_true",
                        help="print only problems (cron e-mails you only when something is wrong)")
    args = parser.parse_args()
    out_dir = os.path.abspath(os.path.expanduser(args.out))
    work_dir = os.path.abspath(os.path.expanduser(args.work))
    QUIET = args.quiet
    if not os.path.isdir(work_dir):
        os.makedirs(work_dir)
    LOG_FILE = os.path.join(work_dir, "update.log")
    trim_log(LOG_FILE)

    # Only one update at a time (a slow run must not overlap the next cron start).
    lock = os.path.join(work_dir, "update.lock")
    try:
        if os.path.exists(lock) and time.time() - os.path.getmtime(lock) > 3 * 3600:
            os.remove(lock)  # left behind by a run that was killed
        os.close(os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY))
    except OSError:
        log("Another update is still running; this one stops.", problem=True)
        return 1

    started = time.time()
    try:
        run(out_dir, work_dir, args.force)
        log("Done in %d seconds." % (time.time() - started))
        return 0
    except Exception as error:
        log("Update failed, the website keeps the previous data: %s" % error, problem=True)
        if LOG_FILE:
            with io.open(LOG_FILE, "a", encoding="utf-8") as f:
                f.write(traceback.format_exc())
        return 1
    finally:
        try:
            os.remove(lock)
        except OSError:
            pass


if __name__ == "__main__":
    sys.exit(main())
