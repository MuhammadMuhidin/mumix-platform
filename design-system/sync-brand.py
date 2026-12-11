import argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
TARGETS=["apps/landing/src/styles/brand.css","apps/cash/src/app/brand.css","apps/booking/src/app/brand.css","apps/order/src/app/brand.css","apps/wedding/services/web-frontend/src/app/brand.css"]
parser=argparse.ArgumentParser()
parser.add_argument("--check",action="store_true")
args=parser.parse_args()
source=(ROOT/"design-system/brand.css").read_bytes()
for target in TARGETS:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=source: raise SystemExit("Brand CSS drift: "+target)
    else: path.write_bytes(source)
print("MUMIX brand CSS: five product contexts")

nav_source=(ROOT/"design-system/store-nav.jsx").read_bytes()
for target in ["apps/cash/src/app/components/store-nav.jsx","apps/order/src/app/components/store-nav.jsx","apps/booking/src/app/components/store-nav.jsx"]:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=nav_source: raise SystemExit("Store navigation drift: "+target)
    else:
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(nav_source)
print("MUMIX store navigation: Cash, Order, Booking")

for filename,relative in [("subscription.css","subscription.css"),("subscription-card.jsx","components/subscription-card.jsx")]:
    source=(ROOT/"design-system"/filename).read_bytes()
    for product in ("cash","order","booking"):
        path=ROOT/"apps"/product/"src"/"app"/relative
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Subscription UI drift: "+str(path.relative_to(ROOT)))
        else:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(source)
print("MUMIX subscription cards: Cash, Order, Booking")

for filename, targets in {"dashboard-shell.jsx": ["apps/wedding/services/web-frontend/src/components/dashboard-shell.jsx","apps/cash/src/app/components/dashboard-shell.jsx","apps/order/src/app/components/dashboard-shell.jsx","apps/booking/src/app/components/dashboard-shell.jsx"], "dashboard.css": ["apps/wedding/services/web-frontend/src/app/dashboard.css","apps/cash/src/app/dashboard.css","apps/order/src/app/dashboard.css","apps/booking/src/app/dashboard.css"]}.items():
    source=(ROOT/"design-system"/filename).read_bytes()
    for target in targets:
        path=ROOT/target
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Dashboard UI drift: "+target)
        else:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(source)
print("MUMIX shared dashboard: Wedding, Cash, Order, Booking")

for filename,relative in [("skeleton.css","skeleton.css"),("page-skeleton.jsx","components/page-skeleton.jsx")]:
    source=(ROOT/"design-system"/filename).read_bytes()
    for product in ("cash","order","booking"):
        path=ROOT/"apps"/product/"src"/"app"/relative
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Skeleton UI drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX skeleton UI: Cash, Order, Booking")

# Shared product home skeleton, based on Wedding. Internal skeletons remain separate.
for filename in ("landing-skeleton.jsx", "landing-skeleton.css"):
    source=(ROOT/"design-system"/filename).read_bytes()
    for directory in ["apps/cash/src/app/components", "apps/order/src/app/components", "apps/booking/src/app/components", "apps/wedding/services/web-frontend/src/components"]:
        path=ROOT/directory/filename
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Landing skeleton UI drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX product home skeleton: Wedding, Cash, Order, Booking")

# Catch newly added App Router pages without a local loading boundary.
for product in ("cash","order","booking"):
    app=ROOT/"apps"/product/"src"/"app"
    for page in sorted(p for p in app.rglob("page.*") if p.suffix in (".tsx",".jsx",".ts",".js")):
        if not any((page.parent/("loading"+ext)).is_file() for ext in (".tsx",".jsx",".ts",".js")):
            raise SystemExit("Missing page loading boundary: "+str(page.relative_to(ROOT)))
print("MUMIX route loading coverage: Cash, Order, Booking")

for filename,relative in [("onboarding.css","onboarding.css"),("onboarding.jsx","components/onboarding.jsx")]:
    source=(ROOT/"design-system"/filename).read_bytes()
    for product in ("cash","order","booking"):
        path=ROOT/"apps"/product/"src"/"app"/relative
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Onboarding UI drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX onboarding UI: Cash, Order, Booking")

# Astro landing uses real image readiness rather than React route loading.
source=(ROOT/"design-system/media-skeleton.css").read_bytes()
path=ROOT/"apps/landing/src/styles/media-skeleton.css"
if args.check:
    if path.read_bytes()!=source: raise SystemExit("Landing media skeleton CSS drift")
else: path.write_bytes(source)
print("MUMIX skeleton UI: static landing media")

source=(ROOT/"design-system/secure-password-field.jsx").read_bytes()
for target in ["apps/booking/src/app/components/secure-password-field.jsx","apps/cash/src/app/components/secure-password-field.jsx","apps/order/src/app/components/secure-password-field.jsx","apps/wedding/services/web-frontend/src/components/secure-password-field.jsx"]:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=source: raise SystemExit("Password field drift: "+target)
    else: path.write_bytes(source)
print("MUMIX password fields: Wedding, Cash, Order, Booking")

for filename in ("password-recovery.jsx", "password-recovery.css"):
    source=(ROOT/"design-system"/filename).read_bytes()
    for directory in ["apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components","apps/wedding/services/web-frontend/src/components"]:
        path=ROOT/directory/filename
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Password recovery UI drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX password recovery: Wedding, Cash, Order, Booking")

for filename in ("admin-refresh.jsx", "use-admin-refresh.jsx"):
    source=(ROOT/"design-system"/filename).read_bytes()
    directories = [
        "apps/cash/src/app/components", "apps/order/src/app/components",
        "apps/wedding/services/web-frontend/src/components",
    ]
    if filename == "use-admin-refresh.jsx":
        directories.append("apps/booking/src/app/components")
    for directory in directories:
        path=ROOT/directory/filename
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Admin refresh drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX automatic admin refresh: Wedding, Cash, Order, Booking")

source=(ROOT/"design-system/issued-credential.jsx").read_bytes()
for target in ["apps/booking/src/app/components/issued-credential.jsx","apps/order/src/app/components/issued-credential.jsx"]:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=source: raise SystemExit("Issued credential UI drift: "+target)
    else: path.write_bytes(source)
print("MUMIX operational credentials: Order, Booking")


# Copyright year stays current in browser tabs, including the static portal.
for filename in ("copyright-year.mjs", "copyright-year-view.jsx"):
    source=(ROOT/"design-system"/filename).read_bytes()
    targets=[ROOT/directory/filename for directory in [
        "apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components",
        "apps/wedding/services/web-frontend/src/components"]]
    if filename=="copyright-year.mjs":
        targets.append(ROOT/"apps/landing/public/assets/copyright-year.js")
    for path in targets:
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Copyright year drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX copyright year: five product contexts")

# Shared public footer templates and public contact details.
for filename in ("ecosystem-footer.jsx", "ecosystem-footer-data.mjs", "ecosystem-footer.astro"):
    source=(ROOT/"design-system"/filename).read_bytes()
    targets=[]
    if filename!="ecosystem-footer.astro":
        targets.extend(ROOT/directory/filename for directory in [
            "apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components",
            "apps/wedding/services/web-frontend/src/components"])
    if filename!="ecosystem-footer.jsx":
        targets.append(ROOT/"apps/landing/src/components"/filename)
    for path in targets:
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Ecosystem footer drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX ecosystem footer: five product contexts")

# Shared viewport reveal: committed copies keep the five build contexts isolated.
for filename in ("scroll-reveal.mjs", "scroll-reveal.css", "scroll-reveal.jsx"):
    source=(ROOT/"design-system"/filename).read_bytes()
    targets=[ROOT/directory/filename for directory in [
        "apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components",
        "apps/wedding/services/web-frontend/src/components"] if filename!="scroll-reveal.jsx" or "wedding" not in directory]
    if filename=="scroll-reveal.mjs":
        # Wedding retains the existing ScrollReveal TSX import path for all consumers.
        wedding_components=ROOT/"apps/wedding/services/web-frontend/src/components"
        targets.remove(wedding_components/filename)
        targets.append(wedding_components/"scroll-reveal-engine.mjs")
        targets.append(ROOT/"apps/landing/public/assets/scroll-reveal.js")
    elif filename=="scroll-reveal.css":
        targets.append(ROOT/"apps/landing/src/styles/scroll-reveal.css")
    for path in targets:
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Scroll reveal drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX scroll reveal: five product contexts")
