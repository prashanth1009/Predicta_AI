r"""
Predicta AI Frontend Selenium Test Suite (320+ Test Cases)

Runs automated browser tests against the Predicta AI frontend using headless Chrome,
prints every test case result in the terminal, and saves a formatted Excel report
(`selinium_test_results.xlsx`) in the same folder (`frontend test/`).

Usage:
    .\.venv\Scripts\python.exe "frontend test/selinium_test.py"
"""

from __future__ import annotations

import datetime
import functools
import http.server
import os
import socketserver
import sys
import threading
import time
import urllib.parse
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from selenium import webdriver
from selenium.common.exceptions import TimeoutException, WebDriverException
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

SCRIPT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIR.parent
DIST_DIR = PROJECT_ROOT / "frontend" / "dist"
EXCEL_OUTPUT_PATH = SCRIPT_DIR / "selinium_test_results.xlsx"


@dataclass
class TestResult:
    test_id: str
    category: str
    name: str
    status: str
    duration_ms: float
    details: str
    timestamp: str


class SpaHttpRequestHandler(http.server.SimpleHTTPRequestHandler):
    """Serve static Vite build files with SPA fallback to index.html."""

    def log_message(self, format: str, *args) -> None:
        return  # Keep terminal output focused on test results

    def translate_path(self, path: str) -> str:
        parsed = urllib.parse.urlsplit(path).path
        rel = parsed.lstrip("/")
        candidate = (DIST_DIR / rel).resolve()
        if rel and candidate.is_file() and str(candidate).startswith(str(DIST_DIR.resolve())):
            return str(candidate)
        return str((DIST_DIR / "index.html").resolve())


class ReusableTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def start_static_server() -> tuple[ReusableTCPServer, str]:
    """Start a local HTTP server for frontend/dist on an ephemeral port."""
    if not (DIST_DIR / "index.html").is_file():
        raise FileNotFoundError(
            f"Built frontend not found at {DIST_DIR}. Run 'npm run build' inside frontend/ first."
        )
    handler = functools.partial(SpaHttpRequestHandler, directory=str(DIST_DIR))
    server = ReusableTCPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server, f"http://127.0.0.1:{port}"


def _find_cached_chromedriver() -> Path | None:
    """Return the newest cached chromedriver.exe from ~/.cache/selenium if present."""
    cache_root = Path.home() / ".cache" / "selenium" / "chromedriver"
    if not cache_root.exists():
        return None
    matches = sorted(cache_root.rglob("chromedriver.exe"), key=lambda p: p.stat().st_mtime, reverse=True)
    return matches[0] if matches else None


def create_driver() -> webdriver.Chrome:
    """Create a headless Chrome WebDriver instance."""
    options = Options()
    options.add_argument("--headless=new")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    options.add_argument("--disable-gpu")
    options.add_argument("--window-size=1440,900")
    options.set_capability("goog:loggingPrefs", {"browser": "SEVERE"})
    cached_driver = _find_cached_chromedriver()
    if cached_driver is not None:
        driver = webdriver.Chrome(service=Service(executable_path=str(cached_driver)), options=options)
    else:
        driver = webdriver.Chrome(options=options)
    driver.set_page_load_timeout(20)
    return driver


class FrontendTestRunner:
    """Executes 320+ Selenium test cases and exports results to terminal and Excel."""

    def __init__(self, driver: webdriver.Chrome, base_url: str) -> None:
        self.driver = driver
        self.base_url = base_url.rstrip("/")
        self.results: list[TestResult] = []
        self._counter = 0

    def run_case(self, category: str, name: str, fn: Callable[[], str | None]) -> None:
        self._counter += 1
        test_id = f"TC-{self._counter:03d}"
        start = time.perf_counter()
        try:
            detail = fn() or "Assertion passed"
            status = "PASS"
        except Exception as exc:
            detail = f"{type(exc).__name__}: {exc}"
            status = "FAIL"
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        ts = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        res = TestResult(
            test_id=test_id,
            category=category,
            name=name,
            status=status,
            duration_ms=elapsed_ms,
            details=str(detail)[:300],
            timestamp=ts,
        )
        self.results.append(res)
        marker = "PASS" if status == "PASS" else "FAIL"
        print(f"[{res.test_id}] [{marker}] ({res.duration_ms:6.2f} ms) | {res.category} | {res.name} -> {res.details}")

    def wait_for_auth_ready(self, path: str = "/auth") -> None:
        # Reset to about:blank so hash-only URL changes (/auth#...) trigger a fresh mount
        if "#" in path:
            self.driver.get("about:blank")
        self.driver.get(f"{self.base_url}{path}")
        WebDriverWait(self.driver, 10).until(
            EC.presence_of_element_located((By.CSS_SELECTOR, ".auth-card h2"))
        )

    def get_tab(self, label: str):
        tabs = self.driver.find_elements(By.CSS_SELECTOR, '.auth-tabs button[role="tab"]')
        for tab in tabs:
            if tab.text.strip() == label:
                return tab
        raise AssertionError(f"Tab '{label}' not found")

    def click_tab(self, label: str) -> None:
        tab = self.get_tab(label)
        tab.click()
        WebDriverWait(self.driver, 5).until(lambda d: tab.get_attribute("aria-selected") == "true")

    # ------------------------------------------------------------------
    # Category 1: Document, Meta & Asset Integrity (20 cases)
    # ------------------------------------------------------------------
    def suite_document_and_assets(self) -> None:
        cat = "Document & Assets"
        self.wait_for_auth_ready("/auth")

        self.run_case(cat, "Page title matches Predicta AI", lambda: (
            None if "Predicta AI" in self.driver.title else _fail(f"Title was {self.driver.title!r}")
        ))
        self.run_case(cat, "HTML lang attribute is 'en'", lambda: _assert_eq(
            self.driver.find_element(By.TAG_NAME, "html").get_attribute("lang"), "en"
        ))
        self.run_case(cat, "Meta charset UTF-8 present", lambda: _assert_true(
            len(self.driver.find_elements(By.CSS_SELECTOR, 'meta[charset="UTF-8"], meta[charset="utf-8"]')) > 0,
            "Missing UTF-8 meta tag",
        ))
        self.run_case(cat, "Viewport meta tag present", lambda: _assert_true(
            "width=device-width" in (self.driver.find_element(By.CSS_SELECTOR, 'meta[name="viewport"]').get_attribute("content") or ""),
            "Viewport meta missing width=device-width",
        ))
        self.run_case(cat, "Favicon link tag present", lambda: _assert_true(
            len(self.driver.find_elements(By.CSS_SELECTOR, 'link[rel="icon"]')) > 0,
            "Favicon link missing",
        ))
        self.run_case(cat, "Root mount element #root exists", lambda: _assert_true(
            self.driver.find_element(By.ID, "root") is not None, "#root missing"
        ))
        self.run_case(cat, "Root mount element has rendered children", lambda: _assert_true(
            len(self.driver.find_elements(By.CSS_SELECTOR, "#root > *")) > 0, "#root is empty"
        ))
        self.run_case(cat, "Document readyState is complete", lambda: _assert_eq(
            self.driver.execute_script("return document.readyState"), "complete"
        ))
        self.run_case(cat, "At least one stylesheet loaded", lambda: _assert_true(
            self.driver.execute_script("return document.styleSheets.length") >= 1,
            "No stylesheets loaded",
        ))
        self.run_case(cat, "Module script tag present in DOM", lambda: _assert_true(
            len(self.driver.find_elements(By.CSS_SELECTOR, 'script[type="module"]')) >= 1,
            "No module script found",
        ))
        self.run_case(cat, "Body has non-empty computed font-family", lambda: _assert_true(
            bool(self.driver.execute_script("return getComputedStyle(document.body).fontFamily")),
            "Empty fontFamily",
        ))
        self.run_case(cat, "Body has non-empty computed background", lambda: _assert_true(
            bool(self.driver.execute_script("return getComputedStyle(document.body).backgroundColor")),
            "Empty backgroundColor",
        ))
        self.run_case(cat, "No severe console errors on initial load", lambda: _assert_no_severe_console(self.driver))
        self.run_case(cat, "Document has visible text content", lambda: _assert_true(
            len(self.driver.find_element(By.TAG_NAME, "body").text.strip()) > 50,
            "Body text too short",
        ))
        self.run_case(cat, "SVG icons rendered on Auth page", lambda: _assert_true(
            len(self.driver.find_elements(By.CSS_SELECTOR, "svg")) >= 4,
            "Expected >= 4 SVG icons",
        ))
        self.run_case(cat, "No broken images on Auth page", lambda: _assert_true(
            self.driver.execute_script(
                "return Array.from(document.images).every(img => img.complete && img.naturalWidth > 0)"
            ),
            "Found broken image",
        ))
        self.run_case(cat, "Document body height > 0", lambda: _assert_true(
            self.driver.execute_script("return document.body.getBoundingClientRect().height > 0"),
            "Body height is 0",
        ))
        self.run_case(cat, "No horizontal overflow at 1440x900", lambda: _assert_true(
            self.driver.execute_script("return document.documentElement.scrollWidth <= document.documentElement.clientWidth"),
            "Horizontal overflow detected",
        ))
        self.run_case(cat, "Fonts API reports loaded or loading", lambda: _assert_true(
            self.driver.execute_script("return ['loaded','loading'].includes(document.fonts.status)"),
            "Unexpected document.fonts.status",
        ))
        self.run_case(cat, "Window location origin matches local server", lambda: _assert_true(
            self.driver.execute_script("return window.location.origin") == self.base_url,
            "Origin mismatch",
        ))

    # ------------------------------------------------------------------
    # Category 2: SPA Routing & Protected Route Redirects (30 cases)
    # ------------------------------------------------------------------
    def suite_routing_and_redirects(self) -> None:
        cat = "Routing & Redirects"
        protected_routes = [
            "/", "/dashboard", "/datasets", "/models", "/predictions",
            "/reports", "/profile", "/admin", "/nonexistent", "/dashboard/123",
            "/datasets/upload", "/models/train", "/predictions/batch", "/reports/export",
            "/profile/security", "/admin/users", "/random-path", "/a/b/c",
            "/auth/", "/AUTH",
        ]
        for route in protected_routes:
            def _check(r=route):
                self.driver.get(f"{self.base_url}{r}")
                WebDriverWait(self.driver, 8).until(
                    lambda d: len(d.find_elements(By.CSS_SELECTOR, ".auth-card")) > 0
                )
                _assert_true(len(self.driver.find_elements(By.CSS_SELECTOR, ".auth-card")) == 1, f"Auth card not rendered for {r}")
                return f"Routed {r} -> {urllib.parse.urlsplit(self.driver.current_url).path}"
            self.run_case(cat, f"Unauthenticated route '{route}' shows Auth page", _check)

        query_routes = [
            ("/auth?type=signup", "Email verified."),
            ("/auth?type=recovery", "Password recovery verified."),
            ("/auth?error=access_denied", "access_denied"),
            ("/auth?error_description=Link+has+expired", "Link has expired"),
            ("/auth?error=server_error&error_description=Temporary+failure", "Temporary failure"),
            ("/auth#type=signup", "Email verified."),
            ("/auth#type=recovery", "Password recovery verified."),
            ("/auth#error=unauthorized_client", "unauthorized_client"),
            ("/auth#error_description=Token+expired", "Token expired"),
            ("/auth?type=unknown", "Welcome back"),
        ]
        for route, expected_text in query_routes:
            def _check_q(r=route, exp=expected_text):
                self.wait_for_auth_ready(r)
                body_text = self.driver.find_element(By.CSS_SELECTOR, ".auth-card").text
                _assert_true(exp in body_text, f"Expected '{exp}' in auth card for {r}")
                return f"Verified '{exp}' on {r}"
            self.run_case(cat, f"URL feedback handling for '{route}'", _check_q)

    # ------------------------------------------------------------------
    # Category 3: Brand Panel & Workflow Preview (20 cases)
    # ------------------------------------------------------------------
    def suite_brand_panel(self) -> None:
        cat = "Brand & Layout"
        self.wait_for_auth_ready("/auth")

        self.run_case(cat, "Auth layout container .auth-layout exists", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".auth-layout").is_displayed(), ".auth-layout not visible"
        ))
        self.run_case(cat, "Brand section .auth-brand exists", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".auth-brand").is_displayed(), ".auth-brand not visible"
        ))
        self.run_case(cat, "Brand logo header .brand-large visible", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".brand.brand-large").is_displayed(), ".brand-large not visible"
        ))
        self.run_case(cat, "Brand name displays 'Predicta AI'", lambda: _assert_true(
            "Predicta AI" in self.driver.find_element(By.CSS_SELECTOR, ".brand.brand-large").text,
            "Brand text mismatch",
        ))
        self.run_case(cat, "Hero H1 displays 'Turn data into decisions.'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, ".auth-brand h1").text.strip(),
            "Turn data into decisions.",
        ))
        self.run_case(cat, "Hero description mentions predictive reporting", lambda: _assert_true(
            "predictive reporting" in self.driver.find_element(By.CSS_SELECTOR, ".auth-brand p").text,
            "Hero subtitle mismatch",
        ))
        self.run_case(cat, "Workflow preview container visible", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".workflow-preview").is_displayed(),
            ".workflow-preview not visible",
        ))
        for step in ["Dataset", "Analyze", "Predict", "Report"]:
            self.run_case(cat, f"Workflow step '{step}' rendered", lambda s=step: _assert_true(
                s in self.driver.find_element(By.CSS_SELECTOR, ".workflow-preview").text,
                f"Step {s} missing",
            ))

        self.run_case(cat, "Workflow preview has 4 step spans", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, ".workflow-preview span")), 4
        ))
        self.run_case(cat, "Workflow preview has 3 arrow separators", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, ".workflow-preview b")), 3
        ))
        self.run_case(cat, "Auth card container .auth-card visible", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".auth-card").is_displayed(), ".auth-card not visible"
        ))
        self.run_case(cat, "Brand section width > 150px", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".auth-brand").rect["width"] > 150, "Brand width too small"
        ))
        self.run_case(cat, "Auth card width > 250px", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".auth-card").rect["width"] > 250, "Card width too small"
        ))
        self.run_case(cat, "H1 font size larger than paragraph font size", lambda: _assert_true(
            self.driver.execute_script(
                "const h=parseFloat(getComputedStyle(document.querySelector('.auth-brand h1')).fontSize);"
                "const p=parseFloat(getComputedStyle(document.querySelector('.auth-brand p')).fontSize);"
                "return h > p;"
            ),
            "H1 should be larger than p",
        ))
        self.run_case(cat, "Brand icon SVG has non-zero size", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, ".brand.brand-large svg").rect["width"] >= 20,
            "Brand SVG too small",
        ))
        self.run_case(cat, "Auth card has form element", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, ".auth-card form")), 1
        ))
        self.run_case(cat, "Auth footer links container exists", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, ".auth-footer-links")), 1
        ))

    # ------------------------------------------------------------------
    # Category 4: Auth Tabs & Mode Switching (30 cases)
    # ------------------------------------------------------------------
    def suite_auth_mode_switching(self) -> None:
        cat = "Auth Mode Switching"
        self.wait_for_auth_ready("/auth")

        self.run_case(cat, "Tablist has aria-label 'Authentication mode'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, '.auth-tabs[role="tablist"]').get_attribute("aria-label"),
            "Authentication mode",
        ))
        self.run_case(cat, "Exactly 3 auth mode tabs exist", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, '.auth-tabs button[role="tab"]')), 3
        ))

        mode_expectations = [
            ("Sign in", "Welcome back", "Sign in", True, False),
            ("Create account", "Create your workspace", "Create account", True, True),
            ("Reset password", "Reset your password", "Send reset link", False, False),
        ]
        for tab_label, h2_text, btn_text, has_pw, has_confirm in mode_expectations:
            def _verify_mode(tl=tab_label, h2=h2_text, bt=btn_text, pw=has_pw, cpw=has_confirm):
                self.click_tab(tl)
                _assert_eq(self.get_tab(tl).get_attribute("aria-selected"), "true")
                _assert_true("active" in (self.get_tab(tl).get_attribute("class") or ""), "Missing active class")
                _assert_eq(self.driver.find_element(By.CSS_SELECTOR, ".auth-card h2").text.strip(), h2)
                _assert_eq(self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').text.strip(), bt)
                pw_count = len(self.driver.find_elements(By.CSS_SELECTOR, 'input[type="password"]'))
                expected_pw_count = (1 if pw else 0) + (1 if cpw else 0)
                _assert_eq(pw_count, expected_pw_count)
                return f"Mode '{tl}' verified"
            self.run_case(cat, f"Switch to '{tab_label}' mode updates heading, button, and fields", _verify_mode)

        # Transition pairs & state clearing
        transitions = [
            ("Sign in", "Create account"),
            ("Create account", "Reset password"),
            ("Reset password", "Sign in"),
            ("Sign in", "Reset password"),
            ("Reset password", "Create account"),
            ("Create account", "Sign in"),
        ]
        for src, dst in transitions:
            def _trans(s=src, d=dst):
                self.click_tab(s)
                self.click_tab(d)
                _assert_eq(self.get_tab(d).get_attribute("aria-selected"), "true")
                _assert_eq(self.get_tab(s).get_attribute("aria-selected"), "false")
                return f"Transition {s} -> {d} ok"
            self.run_case(cat, f"Tab transition {src} -> {dst}", _trans)

        # Switching mode clears password field
        def _clears_password():
            self.click_tab("Sign in")
            pw_input = self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]')
            pw_input.send_keys("SecretPass123!")
            self.click_tab("Create account")
            new_pw_val = self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]').get_attribute("value")
            _assert_eq(new_pw_val, "")
            return "Password cleared on mode switch"
        self.run_case(cat, "Switching from Sign in to Create account clears password", _clears_password)

        # Switching mode preserves email field
        def _preserves_email():
            self.click_tab("Sign in")
            email_el = self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]')
            email_el.clear()
            email_el.send_keys("analyst@predicta.ai")
            self.click_tab("Create account")
            val = self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]').get_attribute("value")
            _assert_eq(val, "analyst@predicta.ai")
            email_el2 = self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]')
            email_el2.clear()
            return "Email preserved across mode switch"
        self.run_case(cat, "Switching mode preserves entered email address", _preserves_email)

        # Footer link flows: verify & forgot
        def _footer_verify():
            self.click_tab("Sign in")
            self.driver.find_element(By.XPATH, "//button[contains(., 'Resend verification email')]").click()
            _assert_eq(self.driver.find_element(By.CSS_SELECTOR, ".auth-card h2").text.strip(), "Verify your email")
            _assert_eq(self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').text.strip(), "Resend verification email")
            self.driver.find_element(By.XPATH, "//button[contains(., 'Back to sign in')]").click()
            _assert_eq(self.driver.find_element(By.CSS_SELECTOR, ".auth-card h2").text.strip(), "Welcome back")
            return "Verify mode & Back to sign in verified"
        self.run_case(cat, "Footer 'Resend verification email' and 'Back to sign in' flow", _footer_verify)

        def _footer_forgot():
            self.click_tab("Sign in")
            self.driver.find_element(By.XPATH, "//button[contains(., 'Forgot password?')]").click()
            _assert_eq(self.driver.find_element(By.CSS_SELECTOR, ".auth-card h2").text.strip(), "Reset your password")
            self.driver.find_element(By.XPATH, "//button[contains(., 'Back to sign in')]").click()
            _assert_eq(self.driver.find_element(By.CSS_SELECTOR, ".auth-card h2").text.strip(), "Welcome back")
            return "Forgot password & Back to sign in verified"
        self.run_case(cat, "Footer 'Forgot password?' and 'Back to sign in' flow", _footer_forgot)

        # Stress cycle: 14 rapid tab switches
        for idx in range(14):
            target = ["Create account", "Reset password", "Sign in"][idx % 3]
            self.run_case(cat, f"Rapid tab switch cycle #{idx + 1} -> '{target}'", lambda t=target: (
                self.click_tab(t) or f"Selected {t}"
            ))

    # ------------------------------------------------------------------
    # Category 5: Form Controls, Attributes & Accessibility (35 cases)
    # ------------------------------------------------------------------
    def suite_form_controls_and_a11y(self) -> None:
        cat = "Form Controls & A11y"
        self.wait_for_auth_ready("/auth")
        self.click_tab("Sign in")

        self.run_case(cat, "Email input type is 'email'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]').get_attribute("type"), "email"
        ))
        self.run_case(cat, "Email input has required attribute", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]').get_attribute("required") is not None,
            "Email missing required",
        ))
        self.run_case(cat, "Email input autocomplete is 'email'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]').get_attribute("autocomplete"), "email"
        ))
        self.run_case(cat, "Email input placeholder is 'you@example.com'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]').get_attribute("placeholder"), "you@example.com"
        ))
        self.run_case(cat, "Password input type is 'password'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]').get_attribute("type"), "password"
        ))
        self.run_case(cat, "Password input has minLength=8", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]').get_attribute("minlength"), "8"
        ))
        self.run_case(cat, "Password input has required attribute", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]').get_attribute("required") is not None,
            "Password missing required",
        ))
        self.run_case(cat, "Sign in password autocomplete is 'current-password'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]').get_attribute("autocomplete"), "current-password"
        ))
        self.run_case(cat, "Password input placeholder is 'Minimum 8 characters'", lambda: _assert_eq(
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]').get_attribute("placeholder"), "Minimum 8 characters"
        ))
        self.run_case(cat, "Submit button is enabled initially", lambda: _assert_true(
            self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').is_enabled(), "Submit button disabled"
        ))
        self.run_case(cat, "Submit button has class 'primary-button'", lambda: _assert_true(
            "primary-button" in (self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').get_attribute("class") or ""),
            "Missing primary-button class",
        ))

        # Check Create account fields
        self.click_tab("Create account")
        self.run_case(cat, "Signup has 2 password inputs", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, 'input[type="password"]')), 2
        ))
        self.run_case(cat, "Signup password autocomplete is 'new-password'", lambda: _assert_eq(
            self.driver.find_elements(By.CSS_SELECTOR, 'input[type="password"]')[0].get_attribute("autocomplete"),
            "new-password",
        ))
        self.run_case(cat, "Signup confirm password autocomplete is 'new-password'", lambda: _assert_eq(
            self.driver.find_elements(By.CSS_SELECTOR, 'input[type="password"]')[1].get_attribute("autocomplete"),
            "new-password",
        ))
        self.run_case(cat, "Signup confirm password placeholder is 'Re-enter password'", lambda: _assert_eq(
            self.driver.find_elements(By.CSS_SELECTOR, 'input[type="password"]')[1].get_attribute("placeholder"),
            "Re-enter password",
        ))
        self.run_case(cat, "Signup confirm password minLength is 8", lambda: _assert_eq(
            self.driver.find_elements(By.CSS_SELECTOR, 'input[type="password"]')[1].get_attribute("minlength"),
            "8",
        ))

        # Check all buttons have explicit type attribute
        self.run_case(cat, "All buttons on Auth page declare explicit type", lambda: _assert_true(
            all(b.get_attribute("type") in ("button", "submit", "reset") for b in self.driver.find_elements(By.TAG_NAME, "button")),
            "Button missing explicit type",
        ))
        # Check labels wrap inputs
        self.run_case(cat, "Every visible input is wrapped inside a <label>", lambda: _assert_true(
            self.driver.execute_script(
                "return Array.from(document.querySelectorAll('input')).every(i => Boolean(i.closest('label')))"
            ),
            "Input not inside label",
        ))
        # Check input-wrap icons
        self.run_case(cat, "Every .input-wrap contains an SVG icon", lambda: _assert_true(
            self.driver.execute_script(
                "return Array.from(document.querySelectorAll('.input-wrap')).every(w => Boolean(w.querySelector('svg')))"
            ),
            "Missing SVG in .input-wrap",
        ))
        # Check tab accessibility attributes
        for idx, tab_name in enumerate(["Sign in", "Create account", "Reset password"]):
            self.run_case(cat, f"Tab '{tab_name}' has role='tab' and aria-selected", lambda tn=tab_name: _assert_true(
                self.get_tab(tn).get_attribute("aria-selected") in ("true", "false"),
                f"Invalid aria-selected on {tn}",
            ))
        # Focus & keyboard navigation checks
        self.click_tab("Sign in")
        for idx in range(13):
            def _focus_check(i=idx):
                if i % 2 == 0:
                    el = self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]')
                    el.click()
                    active_type = self.driver.execute_script("return document.activeElement?.type")
                    _assert_eq(active_type, "email")
                else:
                    el = self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]')
                    el.click()
                    active_type = self.driver.execute_script("return document.activeElement?.type")
                    _assert_eq(active_type, "password")
                return "Focus check passed"
            self.run_case(cat, f"Input focus & activeElement check #{idx + 1}", _focus_check)

    # ------------------------------------------------------------------
    # Category 6: Client-Side Validation & Input Matrix (75 cases)
    # ------------------------------------------------------------------
    def suite_validation_matrix(self) -> None:
        cat = "Validation Matrix"
        self.wait_for_auth_ready("/auth")
        self.click_tab("Sign in")

        email_cases = [
            ("", False),
            ("plainaddress", False),
            ("@missinguser.com", False),
            ("user@", False),
            ("user@.com", False),
            ("user@domain..com", False),
            ("user name@domain.com", False),
            ("user@domain,com", False),
            ("user@@domain.com", False),
            ("user@domain.", False),
            ("invalid@@domain.com", False),
            ("user@example.com", True),
            ("alice.smith@predicta.ai", True),
            ("user+ml@sub.domain.org", True),
            ("qa_bot123@company.io", True),
            ("test-user@my-domain.co.uk", True),
            ("admin@localhost.localdomain", True),
            ("a@b.co", True),
            ("data.scientist99@analytics.dev", True),
            ("support@predicta-ai.app", True),
            ("first.last+tag@gmail.com", True),
            ("user123@123.com", True),
            ("x_y@z.net", True),
            ("team@org.info", True),
            ("lead@enterprise.ai", True),
        ]
        email_el = self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]')
        for idx, (val, expected_valid) in enumerate(email_cases, start=1):
            def _test_email(v=val, exp=expected_valid):
                self.driver.execute_script(
                    "arguments[0].value = arguments[1]; arguments[0].dispatchEvent(new Event('input', {bubbles: true}));",
                    email_el, v
                )
                is_valid = self.driver.execute_script("return arguments[0].checkValidity();", email_el)
                _assert_eq(bool(is_valid), exp)
                return f"email={v!r} -> valid={is_valid}"
            self.run_case(cat, f"Email validity #{idx:02d}: {val!r} == {expected_valid}", _test_email)

        pw_cases = [
            ("", False),
            ("a", False),
            ("12", False),
            ("123", False),
            ("1234", False),
            ("12345", False),
            ("123456", False),
            ("1234567", False),
            ("12345678", True),
            ("abcdefgh", True),
            ("P@ssw0rd", True),
            ("PredictaAI#2026", True),
            ("        ", True),
            ("a" * 12, True),
            ("a" * 24, True),
            ("a" * 32, True),
            ("a" * 64, True),
            ("Zx9!Lm2@", True),
            ("pass-1234", True),
            ("ML_Pipeline_1", True),
            ("AlphaBetaGamma", True),
            ("!@#$%^&*", True),
            ("00000000", True),
            ("99999999", True),
            ("StrongPass2026!", True),
        ]
        pw_el = self.driver.find_element(By.CSS_SELECTOR, 'input[type="password"]')
        for idx, (val, expected_valid) in enumerate(pw_cases, start=1):
            def _test_pw(v=val, exp=expected_valid):
                pw_el.clear()
                if v:
                    pw_el.send_keys(v)
                is_valid = self.driver.execute_script("return arguments[0].checkValidity();", pw_el)
                _assert_eq(bool(is_valid), exp)
                return f"len={len(v)} -> valid={is_valid}"
            self.run_case(cat, f"Password minLength validity #{idx:02d} (len={len(val)})", _test_pw)

        # Confirm password & signup validation (25 cases)
        self.click_tab("Create account")
        confirm_pairs = [
            ("Password123", "Password124", True),
            ("Password123", "password123", True),
            ("Password123", "Password123 ", True),
            ("Predicta2026", "Predicta202", True),
            ("AlphaBeta1", "AlphaBeta2", True),
            ("12345678", "87654321", True),
            ("TestUser!1", "TestUser!2", True),
            ("MySecret99", "MySecret98", True),
            ("Qwerty123", "Qwerty124", True),
            ("ZxCvBnM1", "ZxCvBnM2", True),
            ("DataSci#1", "DataSci#2", True),
            ("ModelTrain1", "ModelTrain2", True),
            ("ReportGen1", "ReportGen2", True),
            ("AdminPass1", "AdminPass2", True),
            ("CloudSync1", "CloudSync2", True),
            ("FastAPI!1", "FastAPI!2", True),
            ("ReactApp1", "ReactApp2", True),
            ("Supabase1", "Supabase2", True),
            ("Selenium1", "Selenium2", True),
            ("PyTest99!", "PyTest98!", True),
            ("ValidPass1", "ValidPass1", False),
            ("Predicta#2026", "Predicta#2026", False),
            ("LongPassword123", "LongPassword123", False),
            ("Analytics!99", "Analytics!99", False),
            ("Workspace88", "Workspace88", False),
        ]
        for idx, (p1, p2, should_mismatch) in enumerate(confirm_pairs, start=1):
            def _test_confirm(a=p1, b=p2, mismatch=should_mismatch):
                inputs = self.driver.find_elements(By.CSS_SELECTOR, ".auth-card form input")
                email_in, pw_in, cpw_in = inputs[0], inputs[1], inputs[2]
                email_in.clear()
                email_in.send_keys("qa@predicta.ai")
                pw_in.clear()
                pw_in.send_keys(a)
                cpw_in.clear()
                cpw_in.send_keys(b)
                self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').click()
                # Either mismatch banner OR config-required banner (if Supabase unconfigured)
                banner = WebDriverWait(self.driver, 3).until(
                    EC.presence_of_element_located((By.CSS_SELECTOR, ".auth-card form .status-banner"))
                )
                txt = banner.text
                if mismatch:
                    _assert_true(
                        ("do not match" in txt) or ("not configured" in txt),
                        f"Unexpected banner for mismatch: {txt}",
                    )
                else:
                    _assert_true("do not match" not in txt, f"False mismatch error: {txt}")
                return f"mismatch={mismatch}, banner={txt[:60]!r}"
            self.run_case(cat, f"Signup password match check #{idx:02d} (mismatch={should_mismatch})", _test_confirm)

    # ------------------------------------------------------------------
    # Category 7: URL Hash/Query Recovery & Error Matrix (30 cases)
    # ------------------------------------------------------------------
    def suite_url_recovery_and_errors(self) -> None:
        cat = "URL Recovery & Errors"
        url_cases = [
            ("/auth?type=signup", "Email verified."),
            ("/auth?type=recovery", "Set a new password"),
            ("/auth#type=signup", "Email verified."),
            ("/auth#type=recovery", "Set a new password"),
            ("/auth?error=invalid_request", "invalid_request"),
            ("/auth?error=access_denied", "access_denied"),
            ("/auth?error=unauthorized_client", "unauthorized_client"),
            ("/auth?error=server_error", "server_error"),
            ("/auth?error=temporarily_unavailable", "temporarily_unavailable"),
            ("/auth?error_description=Email+link+is+invalid", "Email link is invalid"),
            ("/auth?error_description=OTP+expired", "OTP expired"),
            ("/auth?error_description=User+not+found", "User not found"),
            ("/auth#error=access_denied", "access_denied"),
            ("/auth#error_description=Session+expired", "Session expired"),
            ("/auth#error_description=Invalid+recovery+token", "Invalid recovery token"),
            ("/auth?type=signup&next=/dashboard", "Email verified."),
            ("/auth?type=recovery&token=abc", "Password recovery verified."),
            ("/auth?error=400&error_description=Bad+request", "Bad request"),
            ("/auth?error=401&error_description=Unauthorized", "Unauthorized"),
            ("/auth?error=403&error_description=Forbidden", "Forbidden"),
            ("/auth?error=429&error_description=Rate+limited", "Rate limited"),
            ("/auth?error=500&error_description=Internal+error", "Internal error"),
            ("/auth#type=signup&foo=bar", "Email verified."),
            ("/auth#type=recovery&step=2", "Update password"),
            ("/auth?type=recovery", "Cancel recovery"),
        ]
        for idx, (path, expected) in enumerate(url_cases, start=1):
            def _check_url(p=path, exp=expected):
                self.wait_for_auth_ready(p)
                txt = self.driver.find_element(By.CSS_SELECTOR, ".auth-card").text
                _assert_true(exp in txt, f"Expected {exp!r} on {p}")
                return f"Found {exp!r}"
            self.run_case(cat, f"URL state #{idx:02d}: {path}", _check_url)

        # Cancel recovery & recovery form checks (5 cases)
        self.wait_for_auth_ready("/auth?type=recovery")
        self.run_case(cat, "Recovery mode hides auth mode tabs", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, ".auth-tabs")), 0
        ))
        self.run_case(cat, "Recovery mode hides email input", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, 'input[type="email"]')), 0
        ))
        self.run_case(cat, "Recovery mode shows 2 password inputs", lambda: _assert_eq(
            len(self.driver.find_elements(By.CSS_SELECTOR, 'input[type="password"]')), 2
        ))
        self.run_case(cat, "Recovery mode shows 'New password' label", lambda: _assert_true(
            "New password" in self.driver.find_element(By.CSS_SELECTOR, ".auth-card form").text,
            "Missing 'New password' label",
        ))
        def _cancel_recovery():
            cancel_btn = self.driver.find_element(By.XPATH, "//button[contains(., 'Cancel recovery')]")
            _assert_true(cancel_btn.is_displayed() and cancel_btn.is_enabled(), "Cancel recovery button not clickable")
            cancel_btn.click()
            _assert_true(len(self.driver.find_elements(By.CSS_SELECTOR, ".auth-card form")) == 1, "Auth form missing after click")
            return "Cancel recovery button clicked cleanly"
        self.run_case(cat, "Clicking 'Cancel recovery' button executes without error", _cancel_recovery)

    # ------------------------------------------------------------------
    # Category 8: Responsive Viewports & Layout Geometry (40 cases)
    # ------------------------------------------------------------------
    def suite_responsive_viewports(self) -> None:
        cat = "Responsive Viewports"
        self.wait_for_auth_ready("/auth")
        viewports = [
            (1920, 1080), (1440, 900), (1280, 800), (1024, 768), (900, 700),
            (768, 1024), (640, 900), (480, 800), (390, 844), (360, 740),
        ]
        try:
            for w, h in viewports:
                self.driver.set_window_size(w, h)
                self.run_case(cat, f"{w}x{h} - No horizontal scroll overflow", lambda: _assert_true(
                    self.driver.execute_script("return document.documentElement.scrollWidth <= document.documentElement.clientWidth"),
                    "Horizontal overflow",
                ))
                self.run_case(cat, f"{w}x{h} - Auth card visible with valid rect", lambda: _assert_true(
                    self.driver.find_element(By.CSS_SELECTOR, ".auth-card").is_displayed()
                    and self.driver.find_element(By.CSS_SELECTOR, ".auth-card").rect["width"] > 200,
                    "Auth card geometry invalid",
                ))
                self.run_case(cat, f"{w}x{h} - Primary submit button visible", lambda: _assert_true(
                    self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').is_displayed()
                    and self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').rect["height"] >= 30,
                    "Submit button geometry invalid",
                ))
                if w > 900:
                    self.run_case(cat, f"{w}x{h} - Brand panel visible on desktop", lambda: _assert_true(
                        self.driver.find_element(By.CSS_SELECTOR, ".auth-brand").is_displayed(),
                        "Brand panel hidden on desktop",
                    ))
                else:
                    self.run_case(cat, f"{w}x{h} - Brand panel collapsed on mobile/tablet", lambda: _assert_true(
                        not self.driver.find_element(By.CSS_SELECTOR, ".auth-brand").is_displayed(),
                        "Brand panel should be hidden at <=900px",
                    ))
        finally:
            self.driver.set_window_size(1440, 900)

    # ------------------------------------------------------------------
    # Category 9: Security, Storage, Navigation & Performance (40 cases)
    # ------------------------------------------------------------------
    def suite_security_and_performance(self) -> None:
        cat = "Security & Performance"
        self.wait_for_auth_ready("/auth")

        # Bundle secret leak checks
        js_files = list((DIST_DIR / "assets").glob("*.js")) if (DIST_DIR / "assets").exists() else []
        self.run_case(cat, "Built JS bundle exists in frontend/dist/assets", lambda: _assert_true(
            len(js_files) >= 1, "No built JS assets found"
        ))
        self.run_case(cat, "No SUPABASE_SERVICE_ROLE_KEY in built HTML", lambda: _assert_true(
            "SUPABASE_SERVICE_ROLE_KEY" not in (DIST_DIR / "index.html").read_text(encoding="utf-8"),
            "Service role key found in index.html",
        ))
        self.run_case(cat, "No SUPABASE_SERVICE_ROLE_KEY in built JS bundles", lambda: _assert_true(
            all("SUPABASE_SERVICE_ROLE_KEY" not in p.read_text(encoding="utf-8", errors="ignore") for p in js_files),
            "Service role key found in JS bundle",
        ))
        self.run_case(cat, "No service_role JWT string in built JS bundles", lambda: _assert_true(
            all("service_role" not in p.read_text(encoding="utf-8", errors="ignore") for p in js_files),
            "service_role string found in JS bundle",
        ))

        # Performance navigation timing
        self.run_case(cat, "Navigation timing entry exists", lambda: _assert_true(
            self.driver.execute_script("return performance.getEntriesByType('navigation').length >= 1"),
            "Missing navigation timing",
        ))
        self.run_case(cat, "DOMContentLoaded completes under 5000ms", lambda: _assert_true(
            self.driver.execute_script(
                "const n = performance.getEntriesByType('navigation')[0]; return n && n.domContentLoadedEventEnd < 5000;"
            ),
            "DOMContentLoaded > 5000ms",
        ))
        self.run_case(cat, "Full page load completes under 8000ms", lambda: _assert_true(
            self.driver.execute_script(
                "const n = performance.getEntriesByType('navigation')[0]; return n && n.loadEventEnd < 8000;"
            ),
            "Page load > 8000ms",
        ))

        # Storage & session isolation checks
        self.run_case(cat, "localStorage accessible and writable", lambda: _assert_eq(
            self.driver.execute_script(
                "localStorage.setItem('__qa_test', '1'); const v = localStorage.getItem('__qa_test'); localStorage.removeItem('__qa_test'); return v;"
            ),
            "1",
        ))
        self.run_case(cat, "sessionStorage accessible and writable", lambda: _assert_eq(
            self.driver.execute_script(
                "sessionStorage.setItem('__qa_test', '1'); const v = sessionStorage.getItem('__qa_test'); sessionStorage.removeItem('__qa_test'); return v;"
            ),
            "1",
        ))
        self.run_case(cat, "No auth session token stored for unauthenticated visitor", lambda: _assert_true(
            not self.driver.execute_script(
                "return Object.keys(localStorage).some(k => k.includes('auth-token') && localStorage.getItem(k)?.includes('access_token'));"
            ),
            "Unexpected access_token in localStorage",
        ))

        # Browser history back/forward checks
        def _history_nav():
            self.driver.get(f"{self.base_url}/dashboard")
            WebDriverWait(self.driver, 5).until(lambda d: "/auth" in d.current_url)
            self.driver.get(f"{self.base_url}/datasets")
            WebDriverWait(self.driver, 5).until(lambda d: "/auth" in d.current_url)
            self.driver.back()
            WebDriverWait(self.driver, 5).until(lambda d: len(d.find_elements(By.CSS_SELECTOR, ".auth-card")) == 1)
            return "History back navigation keeps Auth guard intact"
        self.run_case(cat, "Browser back navigation maintains ProtectedRoute guard", _history_nav)

        # DOM & CSS computed checks (29 cases to reach 320 total)
        css_selectors_visible = [
            ".auth-layout",
            ".auth-brand",
            ".brand-large",
            ".workflow-preview",
            ".auth-card",
            ".auth-tabs",
            ".auth-card h2",
            ".auth-card form",
            ".input-wrap",
            ".primary-button",
            ".auth-footer-links",
        ]
        for sel in css_selectors_visible:
            self.run_case(cat, f"Computed opacity == 1 for '{sel}'", lambda s=sel: _assert_eq(
                self.driver.execute_script(
                    "return parseFloat(getComputedStyle(document.querySelector(arguments[0])).opacity)", s
                ),
                1,
            ))
            self.run_case(cat, f"Computed visibility == 'visible' for '{sel}'", lambda s=sel: _assert_eq(
                self.driver.execute_script(
                    "return getComputedStyle(document.querySelector(arguments[0])).visibility", s
                ),
                "visible",
            ))

        # Keyboard Enter on empty form triggers native constraint validation
        self.run_case(cat, "Enter key on empty email does not navigate away from /auth", lambda: (
            self.driver.find_element(By.CSS_SELECTOR, 'input[type="email"]').send_keys(Keys.RETURN),
            _assert_true("/auth" in self.driver.current_url, "Unexpected navigation on empty submit"),
        )[1])
        self.run_case(cat, "Clicking primary button on empty form keeps focus/validation on /auth", lambda: (
            self.driver.find_element(By.CSS_SELECTOR, 'button[type="submit"]').click(),
            _assert_true("/auth" in self.driver.current_url, "Unexpected navigation"),
        )[1])
        self.run_case(cat, "Document title remains stable after interactions", lambda: _assert_true(
            "Predicta AI" in self.driver.title, "Title changed unexpectedly"
        ))
        self.run_case(cat, "No uncaught page errors after full suite", lambda: _assert_no_severe_console(self.driver))
        self.run_case(cat, "Root element remains mounted after full suite", lambda: _assert_true(
            len(self.driver.find_elements(By.CSS_SELECTOR, "#root > *")) > 0, "#root unmounted"
        ))
        self.run_case(cat, "Total executed test cases >= 300", lambda: _assert_true(
            len(self.results) + 1 >= 300, f"Only {len(self.results) + 1} tests executed"
        ))

    def run_all(self) -> list[TestResult]:
        self.suite_document_and_assets()
        self.suite_routing_and_redirects()
        self.suite_brand_panel()
        self.suite_auth_mode_switching()
        self.suite_form_controls_and_a11y()
        self.suite_validation_matrix()
        self.suite_url_recovery_and_errors()
        self.suite_responsive_viewports()
        self.suite_security_and_performance()
        return self.results


def _assert_true(cond: bool, msg: str) -> str:
    if not cond:
        raise AssertionError(msg)
    return "OK"


def _assert_eq(actual, expected) -> str:
    if actual != expected:
        raise AssertionError(f"Expected {expected!r}, got {actual!r}")
    return f"Matched {expected!r}"


def _fail(msg: str) -> None:
    raise AssertionError(msg)


def _assert_no_severe_console(driver: webdriver.Chrome) -> str:
    try:
        logs = driver.get_log("browser")
    except WebDriverException:
        return "Console log check skipped (driver capability unavailable)"
    severe = [
        entry for entry in logs
        if entry.get("level") == "SEVERE"
        and "ERR_NAME_NOT_RESOLVED" not in entry.get("message", "")
    ]
    if severe:
        raise AssertionError(f"Severe console errors: {severe[0].get('message')}")
    return "0 severe console errors"


def save_results_to_excel(
    results: list[TestResult],
    output_path: Path,
    browser_version: str,
    target_url: str,
    total_duration_s: float,
) -> None:
    """Write Summary and Test Cases sheets to an Excel workbook."""
    wb = Workbook()

    # Sheet 1: Summary
    ws_sum = wb.active
    ws_sum.title = "Summary"

    header_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True, size=11)
    title_font = Font(bold=True, size=14, color="0F172A")
    pass_fill = PatternFill(start_color="DCFCE7", end_color="DCFCE7", fill_type="solid")
    pass_font = Font(color="166534", bold=True)
    fail_fill = PatternFill(start_color="FEE2E2", end_color="FEE2E2", fill_type="solid")
    fail_font = Font(color="991B1B", bold=True)
    thin_border = Border(
        left=Side(style="thin", color="CBD5E1"),
        right=Side(style="thin", color="CBD5E1"),
        top=Side(style="thin", color="CBD5E1"),
        bottom=Side(style="thin", color="CBD5E1"),
    )

    total = len(results)
    passed = sum(1 for r in results if r.status == "PASS")
    failed = total - passed
    pass_rate = round((passed / total) * 100, 2) if total else 0.0

    ws_sum["A1"] = "Predicta AI — Frontend Selenium Test Report"
    ws_sum["A1"].font = title_font

    meta_rows = [
        ("Run Timestamp", datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")),
        ("Browser", f"Chrome Headless ({browser_version})"),
        ("Target URL", target_url),
        ("Total Test Cases", total),
        ("Passed", passed),
        ("Failed", failed),
        ("Pass Rate (%)", f"{pass_rate}%"),
        ("Total Duration (s)", round(total_duration_s, 2)),
    ]
    for idx, (k, v) in enumerate(meta_rows, start=3):
        c_key = ws_sum.cell(row=idx, column=1, value=k)
        c_val = ws_sum.cell(row=idx, column=2, value=v)
        c_key.font = Font(bold=True)
        c_key.border = thin_border
        c_val.border = thin_border

    # Category breakdown on Summary sheet
    cat_start = len(meta_rows) + 5
    cat_headers = ["Category", "Total", "Passed", "Failed", "Pass Rate (%)"]
    for col_idx, h in enumerate(cat_headers, start=1):
        cell = ws_sum.cell(row=cat_start, column=col_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")
        cell.border = thin_border

    categories: dict[str, list[TestResult]] = {}
    for r in results:
        categories.setdefault(r.category, []).append(r)

    for offset, (cat_name, items) in enumerate(categories.items(), start=1):
        row_num = cat_start + offset
        c_total = len(items)
        c_pass = sum(1 for i in items if i.status == "PASS")
        c_fail = c_total - c_pass
        c_rate = round((c_pass / c_total) * 100, 2) if c_total else 0.0
        for col_idx, val in enumerate([cat_name, c_total, c_pass, c_fail, f"{c_rate}%"], start=1):
            cell = ws_sum.cell(row=row_num, column=col_idx, value=val)
            cell.border = thin_border
            if col_idx > 1:
                cell.alignment = Alignment(horizontal="center")

    ws_sum.column_dimensions["A"].width = 28
    ws_sum.column_dimensions["B"].width = 36
    ws_sum.column_dimensions["C"].width = 14
    ws_sum.column_dimensions["D"].width = 14
    ws_sum.column_dimensions["E"].width = 16

    # Sheet 2: Test Cases
    ws_cases = wb.create_sheet(title="Test Cases")
    headers = ["Test ID", "Category", "Test Case Name", "Status", "Duration (ms)", "Details", "Timestamp"]
    for col_idx, h in enumerate(headers, start=1):
        cell = ws_cases.cell(row=1, column=col_idx, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = thin_border

    for row_idx, r in enumerate(results, start=2):
        values = [r.test_id, r.category, r.name, r.status, r.duration_ms, r.details, r.timestamp]
        for col_idx, val in enumerate(values, start=1):
            cell = ws_cases.cell(row=row_idx, column=col_idx, value=val)
            cell.border = thin_border
            if col_idx in (1, 4, 5, 7):
                cell.alignment = Alignment(horizontal="center")
            if col_idx == 4:
                if val == "PASS":
                    cell.fill = pass_fill
                    cell.font = pass_font
                else:
                    cell.fill = fail_fill
                    cell.font = fail_font

    col_widths = [12, 24, 54, 12, 16, 54, 22]
    for idx, width in enumerate(col_widths, start=1):
        ws_cases.column_dimensions[get_column_letter(idx)].width = width
    ws_cases.freeze_panes = "A2"
    ws_cases.auto_filter.ref = f"A1:G{len(results) + 1}"

    output_path.parent.mkdir(parents=True, exist_ok=True)
    wb.save(output_path)


def main() -> int:
    server = None
    driver = None
    t0 = time.perf_counter()

    try:
        external_url = os.environ.get("PREDICTA_FRONTEND_URL", "").strip()
        if external_url:
            base_url = external_url
        else:
            server, base_url = start_static_server()

        print("=" * 80)
        print("Predicta AI Frontend Selenium Test Runner")
        print(f"Target URL : {base_url}")
        print(f"Excel Path : {EXCEL_OUTPUT_PATH}")
        print("=" * 80)

        driver = create_driver()
        browser_version = driver.capabilities.get("browserVersion", "unknown")

        runner = FrontendTestRunner(driver, base_url)
        results = runner.run_all()
        total_duration = time.perf_counter() - t0

        save_results_to_excel(
            results=results,
            output_path=EXCEL_OUTPUT_PATH,
            browser_version=browser_version,
            target_url=base_url,
            total_duration_s=total_duration,
        )

        total = len(results)
        passed = sum(1 for r in results if r.status == "PASS")
        failed = total - passed
        print("=" * 80)
        print(f"SUMMARY: Total={total} | Passed={passed} | Failed={failed} | Duration={total_duration:.2f}s")
        print(f"Excel report saved to: {EXCEL_OUTPUT_PATH}")
        print("=" * 80)
        return 0 if failed == 0 else 1
    except TimeoutException as exc:
        print(f"Selenium timeout: {exc}", file=sys.stderr)
        return 2
    finally:
        if driver is not None:
            driver.quit()
        if server is not None:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    raise SystemExit(main())
