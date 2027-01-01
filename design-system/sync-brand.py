import argparse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
TARGETS=["apps/landing/src/styles/brand.css","apps/cash/src/app/brand.css","apps/booking/src/app/brand.css","apps/order/src/app/brand.css"]
parser=argparse.ArgumentParser()
parser.add_argument("--check",action="store_true")
args=parser.parse_args()
source=(ROOT/"design-system/brand.css").read_bytes()
for target in TARGETS:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=source: raise SystemExit("Brand CSS drift: "+target)
    else: path.write_bytes(source)
print("MUMIX brand CSS: four product contexts")

nav_source=(ROOT/"design-system/store-nav.jsx").read_bytes()
for target in ["apps/cash/src/app/components/store-nav.jsx","apps/order/src/app/components/store-nav.jsx","apps/booking/src/app/components/store-nav.jsx"]:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=nav_source: raise SystemExit("Store navigation drift: "+target)
    else:
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(nav_source)
print("MUMIX store navigation: Cash, Order, Booking")

for filename,relative in [("subscription.css","subscription.css"),("subscription-card.jsx","components/subscription-card.jsx"),("subscription-plans.jsx","components/subscription-plans.jsx")]:
    source=(ROOT/"design-system"/filename).read_bytes()
    for product in ("cash","order","booking"):
        path=ROOT/"apps"/product/"src"/"app"/relative
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Subscription UI drift: "+str(path.relative_to(ROOT)))
        else:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(source)
print("MUMIX subscription cards: Cash, Order, Booking")

for filename, targets in {"dashboard-shell.jsx": ["apps/cash/src/app/components/dashboard-shell.jsx","apps/order/src/app/components/dashboard-shell.jsx","apps/booking/src/app/components/dashboard-shell.jsx"], "dashboard.css": ["apps/cash/src/app/dashboard.css","apps/order/src/app/dashboard.css","apps/booking/src/app/dashboard.css"]}.items():
    source=(ROOT/"design-system"/filename).read_bytes()
    for target in targets:
        path=ROOT/target
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Dashboard UI drift: "+target)
        else:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(source)
print("MUMIX shared dashboard: Cash, Order, Booking")

for filename,relative in [("skeleton.css","skeleton.css"),("page-skeleton.jsx","components/page-skeleton.jsx"),("product-header.jsx","components/product-header.jsx")]:
    source=(ROOT/"design-system"/filename).read_bytes()
    for product in ("cash","order","booking"):
        path=ROOT/"apps"/product/"src"/"app"/relative
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Skeleton UI drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX skeleton UI: Cash, Order, Booking")

# Shared product home skeleton. Internal skeletons remain separate.
for filename in ("landing-skeleton.jsx", "landing-skeleton.css"):
    source=(ROOT/"design-system"/filename).read_bytes()
    for directory in ["apps/cash/src/app/components", "apps/order/src/app/components", "apps/booking/src/app/components"]:
        path=ROOT/directory/filename
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Landing skeleton UI drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX product home skeleton: Cash, Order, Booking")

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

source=(ROOT/"design-system/secure-password-field.jsx").read_bytes()
for target in ["apps/booking/src/app/components/secure-password-field.jsx","apps/cash/src/app/components/secure-password-field.jsx","apps/order/src/app/components/secure-password-field.jsx"]:
    path=ROOT/target
    if args.check:
        if path.read_bytes()!=source: raise SystemExit("Password field drift: "+target)
    else: path.write_bytes(source)
print("MUMIX password fields: Cash, Order, Booking")

for filename in ("password-recovery.jsx", "password-recovery.css", "login-shell.jsx", "pagination-controls.jsx", "pagination.css", "password-change-card.jsx", "email-verification-status.jsx", "trial-signup.jsx"):
    source=(ROOT/"design-system"/filename).read_bytes()
    for directory in ["apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components"]:
        path=ROOT/directory/filename
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Password recovery UI drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX password recovery: Cash, Order, Booking")

for filename in ("admin-refresh.jsx", "use-admin-refresh.jsx"):
    source=(ROOT/"design-system"/filename).read_bytes()
    directories = [
        "apps/cash/src/app/components", "apps/order/src/app/components",
        
    ]
    if filename == "use-admin-refresh.jsx":
        directories.append("apps/booking/src/app/components")
    for directory in directories:
        path=ROOT/directory/filename
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Admin refresh drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX automatic admin refresh: Cash, Order, Booking")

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
        "apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components"]]
    if filename=="copyright-year.mjs":
        targets.append(ROOT/"apps/landing/public/assets/copyright-year.js")
    for path in targets:
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Copyright year drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX copyright year: four product contexts")

# Shared public footer templates and public contact details.
for filename in ("ecosystem-footer.jsx", "ecosystem-footer-data.mjs", "ecosystem-footer.astro"):
    source=(ROOT/"design-system"/filename).read_bytes()
    targets=[]
    if filename!="ecosystem-footer.astro":
        targets.extend(ROOT/directory/filename for directory in [
            "apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components"])
    if filename!="ecosystem-footer.jsx":
        targets.append(ROOT/"apps/landing/src/components"/filename)
    for path in targets:
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Ecosystem footer drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX ecosystem footer: four product contexts")

# Product-specific footer navigation stays identical across every storefront.
link_source=(ROOT/"design-system/ecosystem-links.jsx").read_bytes()
for product in ("cash","order","booking","kos","laundry","absen"):
    path=ROOT/"apps"/product/"src"/"app"/"components"/"ecosystem-links.jsx"
    if args.check:
        if path.read_bytes()!=link_source: raise SystemExit("Ecosystem links drift: "+str(path.relative_to(ROOT)))
    else:
        path.write_bytes(link_source)
print("MUMIX ecosystem links: six product contexts")

# Shared viewport reveal: committed copies keep the four build contexts isolated.
for filename in ("scroll-reveal.mjs", "scroll-reveal.css", "scroll-reveal.jsx"):
    source=(ROOT/"design-system"/filename).read_bytes()
    targets=[ROOT/directory/filename for directory in [
        "apps/booking/src/app/components","apps/cash/src/app/components","apps/order/src/app/components"]]
    if filename=="scroll-reveal.mjs":
        targets.append(ROOT/"apps/landing/public/assets/scroll-reveal.js")
    elif filename=="scroll-reveal.css":
        targets.append(ROOT/"apps/landing/src/styles/scroll-reveal.css")
    for path in targets:
        if args.check:
            if path.read_bytes()!=source: raise SystemExit("Scroll reveal drift: "+str(path.relative_to(ROOT)))
        else: path.write_bytes(source)
print("MUMIX scroll reveal: four product contexts")

# New independent products follow the same canonical presentation and route loading contract.
for product in ("kos","laundry","absen"):
    app=ROOT/"apps"/product/"src"/"app"
    for name in ["store-nav.jsx","product-header.jsx","subscription-card.jsx","subscription-plans.jsx","operations-landing.jsx","page-skeleton.jsx","landing-skeleton.jsx","landing-skeleton.css","secure-password-field.jsx","password-recovery.jsx","password-recovery.css","login-shell.jsx","pagination-controls.jsx","pagination.css","password-change-card.jsx","copyright-year.mjs","copyright-year-view.jsx","ecosystem-footer.jsx","ecosystem-footer-data.mjs","scroll-reveal.mjs","scroll-reveal.css","scroll-reveal.jsx","trial-signup.jsx"]:
        source=(ROOT/"design-system"/name).read_bytes()
        path=app/"components"/name
        if args.check:
            if not path.is_file() or path.read_bytes()!=source: raise SystemExit("UI drift: "+str(path.relative_to(ROOT)))
        else:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(source)
    for name in ["brand.css","dashboard.css","subscription.css","skeleton.css","onboarding.css"]:
        source=(ROOT/"design-system"/name).read_bytes()
        path=app/name
        if args.check:
            if not path.is_file() or path.read_bytes()!=source: raise SystemExit("UI drift: "+str(path.relative_to(ROOT)))
        else:
            path.parent.mkdir(parents=True,exist_ok=True)
            path.write_bytes(source)
    style=app/"style.css"
    source=(ROOT/"design-system"/"operations.css").read_bytes()
    if args.check:
        if not style.is_file() or style.read_bytes()!=source: raise SystemExit("Operations CSS drift: "+str(style.relative_to(ROOT)))
    else: style.write_bytes(source)
    path=app/"components"/"dashboard-shell.jsx"
    source=(ROOT/"design-system"/"dashboard-shell.jsx").read_bytes()
    if args.check:
        if not path.is_file() or path.read_bytes()!=source: raise SystemExit("Dashboard UI drift: "+str(path.relative_to(ROOT)))
    else: path.write_bytes(source)
    for page in app.rglob("page.jsx"):
        if not (page.parent/"loading.jsx").is_file(): raise SystemExit("Missing page loading boundary: "+str(page.relative_to(ROOT)))
print("MUMIX new product canonical UI: Kos, Laundry, Absen")

# Canonical form and reference controls shared by the three new product workspaces.
for product in ("kos","laundry","absen"):
    path=ROOT/"apps"/product/"src/app/dashboard/operations-form.jsx"
    source=(ROOT/"design-system/operations-form.jsx").read_bytes()
    if args.check:
        if not path.is_file() or path.read_bytes()!=source: raise SystemExit("Operational form drift: "+str(path.relative_to(ROOT)))
    else:
        path.parent.mkdir(parents=True,exist_ok=True)
        path.write_bytes(source)

for product in ("kos","laundry","absen"):
    path=ROOT/"apps"/product/"src/app/dashboard/operations-workspace.jsx"
    source=(ROOT/"design-system/operations-workspace.jsx").read_bytes()
    if args.check:
        if not path.is_file() or path.read_bytes()!=source: raise SystemExit("Operational workspace drift: "+str(path.relative_to(ROOT)))
    else: path.write_bytes(source)

for product in ("kos","laundry","absen"):
    path=ROOT/"apps"/product/"src/app/dashboard/business-profile.jsx"
    source=(ROOT/"design-system/business-profile.jsx").read_bytes()
    if args.check:
        if not path.is_file() or path.read_bytes()!=source: raise SystemExit("Business profile drift: "+str(path.relative_to(ROOT)))
    else: path.write_bytes(source)

for product in ("kos","laundry","absen"):
    path=ROOT/"apps"/product/"tests/e2e/account.spec.mjs"
    source=(ROOT/"design-system/operations-account.spec.mjs").read_bytes()
    if args.check:
        if not path.is_file() or path.read_bytes()!=source: raise SystemExit("Operational browser test drift: "+str(path.relative_to(ROOT)))
    else: path.write_bytes(source)
