# Fund data job: daily update for the Fund Returns page

`update_fund_data.py` keeps the website's **Fund Returns** page (`fund-returns.html`) up to date.
It runs on the GoDaddy hosting as a cPanel cron job. It is not connected to GitHub.

## What it does

Each time it runs it asks AMFI whether there are new NAVs. If there are none (most runs, and all
weekends and holidays), it stops within a second. AMFI's server answers "not modified" and sends
nothing. When there are new NAVs, it:

1. Downloads AMFI's latest NAV file (about 1.5 MB) and keeps the **Regular plan, Growth option**
   of every open-ended scheme from every fund house, grouped by SEBI category. Exchange traded funds
   are left out because they are bought on the stock exchange.
   - Some fund houses leave the plan and option columns of that file blank (Motilal Oswal, HSBC,
     Navi, UTI and others). For those, the job reads the plan and option from AMFI's scheme master
     (about 4 MB, once a day), e.g. "Motilal Oswal Midcap Fund-Regular Plan-Growth Option".
   - The growth option is also called "Cumulative" (ICICI Prudential) or "Accumulation".
   - A note such as "(Existing Number of Segregated Portfolios - 1)" is dropped from a fund's name;
     the side pockets themselves ("... (Segregated - 06032020)") are left out.
   - Funds whose last NAV is more than 7 days older than the latest are left out (closed or merged).
   - Each run compares the list with AMFI's Fund Performance list and logs any fund there with a
     regular plan that ours lacks (see "If something goes wrong").
2. Downloads AMFI's past NAVs for 1 month, 6 months, 1, 3 and 5 years ago (5 files of about 4 MB) and
   works out each fund's returns:
   - 1 and 6 months: absolute;
   - 1, 3 and 5 years: compounded yearly (CAGR).

   This is the same method AMFI uses. Where AMFI publishes its own 1, 3 or 5-year figure for the same
   day, that figure is used: AMFI adjusts for unit-price changes and scheme mergers, which a plain NAV
   history can't show. In Dec 2026, 3,591 of 3,610 of our figures matched AMFI's to within 0.05
   percentage points.
3. Adds from AMFI's website: expense ratio (TER, regular plan), risk level (riskometer), benchmark
   and fund size (AUM).
4. Checks the result and writes **one file, `funds.json`** (about 400 KB). It replaces yesterday's
   file, so nothing piles up. If anything looks wrong (AMFI's site down, far fewer funds than last
   time, most returns missing), the old file stays and the page keeps showing the last good data.

It uses only Python's standard library (Python 3.6 or later), so nothing needs installing.

## Setting it up on GoDaddy (cPanel)

Replace `USERNAME` with the cPanel user name (shown in cPanel on the right, under "General information").

1. **Upload the script.** In cPanel > File Manager, create a folder `fund-data-job` in the home folder
   (`/home/USERNAME/fund-data-job`, next to `public_html`, **not inside it**). Upload
   `update_fund_data.py` into it.

2. **Find Python.** In cPanel > Terminal, type:

   ```
   which python3
   python3 --version
   ```

   You need 3.6 or later. The path is usually `/usr/bin/python3`.

3. **Run it once by hand** (in the Terminal):

   ```
   python3 ~/fund-data-job/update_fund_data.py --out ~/public_html/fund-data
   ```

   It takes about a minute and ends with `Wrote ... funds.json` and `Done`. Then open
   `https://YOUR-DOMAIN/fund-data/funds.json` in a browser (you should see data), and
   `https://YOUR-DOMAIN/fund-returns.html`.

4. **Make it run every hour.** In cPanel > Cron Jobs:
   - Under "Cron Email", enter the e-mail address that should hear about problems.
   - Under "Add New Cron Job", choose "Once Per Hour" (`0 * * * *`) and use this command (with your
     Python path from step 2):

     ```
     /usr/bin/python3 /home/USERNAME/fund-data-job/update_fund_data.py --out /home/USERNAME/public_html/fund-data --quiet
     ```

   `--quiet` means it prints only problems, so the cron e-mail arrives only when something is wrong.
   Every hour is fine: AMFI publishes NAVs by about 11 pm, a few funds the next morning, and checks with
   nothing new cost almost nothing. Cron uses the server's clock, which doesn't matter when it runs hourly.

5. **When uploading a new version of the website**, don't delete the `public_html/fund-data` folder.
   It isn't part of the website files; this job owns it. (An upload that only adds and replaces
   files leaves it alone.)

## Checking on it

- Log: `~/fund-data-job/work/update.log` (kept under 1 MB automatically).
- The Fund Returns page shows "NAV as on" and the update time. It warns visitors if the data is more
  than 4 days old.
- To rebuild at once (for example after changing this script):
  `python3 ~/fund-data-job/update_fund_data.py --out ~/public_html/fund-data --force`

## Space and downloads

| | Size |
|---|---|
| `public_html/fund-data/funds.json` | about 400 KB, replaced each day |
| `fund-data-job/work/` (log, state, cache of past NAVs) | 2 to 3 MB; cache files older than 3 days are deleted |
| Download on a day with new NAVs | about 26 MB (latest NAVs, scheme master, 5 past-NAV files, expense ratios, about 50 small requests for risk level and benchmark) |
| Download on an hourly check with nothing new | about 1 KB |

## If something goes wrong

| E-mail or log says | What it means |
|---|---|
| `Could not download ...` | AMFI's site was down or slow. The next hourly run tries again; the page keeps the last data. |
| `Data looks wrong, funds.json not changed` | AMFI's file looked broken (for example half the funds missing). Usually fixed by AMFI within hours. |
| `Could not read AMFI's fund performance data` or `expense ratio file` | That part of AMFI's site changed or was down. Returns still update; risk level, benchmark, fund size or expense ratio keep their last values. If it lasts more than a few days, AMFI has changed its site and the script needs updating. |
| `AMFI category not recognised` | SEBI or AMFI added or renamed a category. Those funds show under "Other" until a rule is added to `CATEGORY_RULES` at the top of the script. |
| `Could not read AMFI's scheme master` | That download failed. The page still updates, but funds that AMFI's NAV file lists without a plan or option (about 30, mostly Motilal Oswal, HSBC, Navi and UTI) are left out until the next run that gets it. |
| `On AMFI's Fund Performance list with a regular plan but not in ours: N (...)` | Logged on every run; it's only e-mailed as a problem when N is more than 5. Two are expected (Dec 2026): LIC MF Unit Linked Insurance (no growth option) and UTI Master Equity Plan Unit Scheme (close-ended in AMFI's NAV file). A longer list means AMFI or a fund house changed how plans or options are written, and `is_regular_growth` in the script needs a look. |
| `Another update is still running` | Two runs overlapped. Harmless if it happens once. |

## On this computer (for previewing the site)

`python update_fund_data.py` without `--out` writes to `fund-data-job/output/`. `npm run dev` serves
that folder as `fund-data/`, so the Fund Returns page works in the local preview. Both `output/` and
`work/` are left out of git.

## Data sources (all AMFI, free and public)

- Latest NAVs: https://portal.amfiindia.com/spages/NAVAll.txt
- Plan and option names (scheme master): https://portal.amfiindia.com/DownloadSchemeData_Po.aspx?mf=0
- Past NAVs: https://portal.amfiindia.com/DownloadNAVHistoryReport_Po.aspx
- Risk level, benchmark, fund size, AMFI's published returns: the data behind
  https://www.amfiindia.com/otherdata/fund-performance
- Expense ratio: the Excel download on https://www.amfiindia.com/ter-of-mf-schemes

The last two are the data feeds of AMFI's own web pages, not a published API, so AMFI could change
them without notice. The script then keeps the last known values and reports the problem; the NAVs
and returns keep working.
