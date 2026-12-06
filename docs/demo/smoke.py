"""Verify the full fresh emulator demo in headless Firefox via local geckodriver."""

import base64
import time
from pathlib import Path

import httpx

CLIENT = 'http://localhost:8081'
ACCOUNTANT = 'http://localhost:5173'
RECEIPTS = Path(__file__).resolve().parent / 'receipts'
ELEMENT = 'element-6066-11e4-a52e-4f735466cecf'


class Browser:
    def __init__(self):
        self.http = httpx.Client(base_url='http://127.0.0.1:4444', timeout=75, trust_env=False)
        options = {'browserName': 'firefox', 'moz:firefoxOptions': {'args': ['-headless']}}
        result = self.http.post('/session', json={'capabilities': {'alwaysMatch': options}})
        result.raise_for_status()
        self.session = '/session/' + result.json()['value']['sessionId']

    def call(self, method, route, data=None):
        response = self.http.request(method, self.session + route, json=data)
        if response.is_error:
            raise RuntimeError(f'{method} {route}: {response.text}')
        return response.json()['value']

    def js(self, code, *args):
        return self.call('POST', '/execute/sync', {'script': code, 'args': args})

    def wait(self, condition, label, seconds=40):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            if result := condition():
                return result
            time.sleep(.3)
        raise AssertionError(f'Missing {label} at {self.call("GET", "/url")}\n{self.js("return document.body.innerText;")}')

    def go(self, url):
        self.call('POST', '/url', {'url': url})

    def text(self, expected, seconds=40):
        self.wait(lambda: expected in (self.js('return document.body.innerText;') or ''), expected, seconds)

    def click(self, label):
        element = self.wait(lambda: self.js('''return Array.from(document.querySelectorAll('button,[role=button],a')).find(e =>
            (e.innerText.trim() === arguments[0] || e.getAttribute('aria-label') === arguments[0]) &&
            e.getBoundingClientRect().width > 0 && !e.disabled && e.getAttribute('aria-disabled') !== 'true');''', label), label)
        self.call('POST', f'/element/{element[ELEMENT]}/click', {})

    def field(self, label):
        return self.wait(lambda: self.js('''return Array.from(document.querySelectorAll('input,textarea,select')).find(e =>
            (e.getAttribute('aria-label') === arguments[0] || e.closest('label')?.firstChild?.textContent.trim() === arguments[0])
            && e.getBoundingClientRect().width > 0);''', label), label)

    def fill(self, label, value):
        route = f'/element/{self.field(label)[ELEMENT]}'
        self.call('POST', route + '/clear', {})
        self.call('POST', route + '/value', {'text': value})

    def select(self, label, value):
        self.js('arguments[0].value = arguments[1]; arguments[0].dispatchEvent(new Event("change", {bubbles:true}));', self.field(label), value)

    def date(self, label, value):
        self.js('''const [el, value] = arguments;
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, value);
            el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true}));''',
                self.field(label), value)

    def metric(self, name, value, client=None):
        self.wait(lambda: self.js(r'''const [name, client] = arguments;
            const scope = client ? Array.from(document.querySelectorAll('article')).find(card => card.querySelector('h2')?.textContent === client) : document;
            return scope?.querySelector(`[data-testid="${name}"]`)?.innerText.replace(/\s/g, ' ');''', name, client) == value,
                  f'{name} = {value}')

    def receipt(self, name, mime):
        raw = base64.b64encode((RECEIPTS / name).read_bytes()).decode('ascii')
        # Feed the headless file dialog, then use Expo's actual file picker result and multipart upload.
        self.js('''const [content, name, type] = arguments; const create = document.createElement.bind(document);
            document.createElement = (tag, ...args) => {
                const input = create(tag, ...args);
                if (tag === 'input') {
                    const emit = input.dispatchEvent.bind(input);
                    input.dispatchEvent = (event) => {
                        if (input.type !== 'file' || event.type !== 'click') return emit(event);
                        document.createElement = create;
                        const file = new File([Uint8Array.from(atob(content), c => c.charCodeAt(0))], name, {type});
                        const transfer = new DataTransfer(); transfer.items.add(file); input.files = transfer.files;
                        return emit(new Event('change', {bubbles: true}));
                    };
                }
                return input;
            };''', raw, name, mime)
        self.click('Browse for PDF or image')
        self.text(name)
        self.click('Process receipt')
        self.text('Receipt captured. Your draft is ready to review.', 75)
        self.click('Open for review')

    def close(self):
        try:
            self.call('DELETE', '')
        finally:
            self.http.close()


def demo(browser):
    browser.go(CLIENT + '/')
    browser.text('Sign in to your account', 105)
    browser.click('Continue as Lina Ben Salem')
    browser.text('No transactions yet')
    client_window = browser.call('GET', '/window')
    sender_window = browser.call('POST', '/window/new', {'type': 'tab'})['handle']
    browser.call('POST', '/window', {'handle': sender_window})
    browser.go(ACCOUNTANT + '/demo/sms-sender')
    browser.click('Use demo accountant')
    browser.select('Recipient', 'demo-client')
    label = 'Encrypted entry sent to your accountant · revision {}.'
    for sample in (1, 2, 3):
        browser.call('POST', '/window', {'handle': sender_window})
        browser.click(f'Sample {sample}')
        message = browser.js('return arguments[0].value;', browser.field('Bank message'))
        browser.click('Send SMS')
        browser.text('Waiting for the client to review and confirm.')
        browser.call('POST', '/window', {'handle': client_window})
        browser.text('New bank SMS')
        browser.wait(lambda: browser.js('return document.querySelector("[data-testid=incoming-sms-banner]")?.textContent.includes(arguments[0]);', message),
                     'matching SMS banner on the client')
        browser.click('Review entry')
        browser.click('Confirm and send securely')
        browser.text(label.format(1))
        browser.go(CLIENT + '/inbox')

    for name, mime in [('receipt-papeterie.jpg', 'image/jpeg'), ('invoice-marche-atlas.pdf', 'application/pdf')]:
        browser.go(CLIENT + '/upload')
        browser.receipt(name, mime)
        browser.click('Confirm and send securely')
        browser.text(label.format(1))
    print('PASS: three bank SMS and both shipped receipt files captured and encrypted.', flush=True)

    browser.call('POST', '/window', {'handle': sender_window})
    browser.go(ACCOUNTANT + '/')
    for name in ('Amine Gharbi', 'Inès Mansouri', 'Lina Ben Salem', 'Mariem Haddad', 'Youssef Trabelsi'):
        browser.text(name)
    browser.metric('pending-count', '5', client='Lina Ben Salem')
    browser.click('Open Lina Ben Salem')
    browser.click('Inspect City Taxi')
    browser.text('12.99 USD')
    browser.click('View original source')
    browser.text('Demo Bank: Payment of USD 12.99')
    browser.click('Request correction')
    comment = 'Change the taxi total to 14.25 USD.'
    browser.fill('Comment for the client', comment)
    browser.click('Send correction request')
    browser.text('Correction sent to Lina Ben Salem.')

    browser.call('POST', '/window', {'handle': client_window})
    browser.go(CLIENT + '/inbox')
    browser.click('Notifications (1 unread)')
    browser.click('Open correction')
    browser.text(comment)
    browser.fill('Amount', '14.25')
    browser.click('Confirm correction and send')
    browser.text(label.format(2))
    print('PASS: linked accountant decrypted and flagged an entry; client sent encrypted revision 2.', flush=True)

    browser.call('POST', '/window', {'handle': sender_window})
    browser.go(ACCOUNTANT + '/clients/demo-client/review')
    for merchant in ('City Taxi', 'Café Jasmin', 'Atelier Papeterie', 'PAPETERIE JASMIN', 'MARCHE ATLAS'):
        browser.click(f'Inspect {merchant}')
        if merchant == 'City Taxi':
            browser.text('REVISION 2')
            browser.text('14.25 USD')
        if merchant in ('PAPETERIE JASMIN', 'MARCHE ATLAS'):
            browser.click('View original source')
            browser.text('Download original image' if merchant == 'PAPETERIE JASMIN' else 'Download original PDF')
        browser.click('Approve entry')
        browser.text(f'{merchant} approved.')
    browser.click('Insights')
    browser.date('Start date', '2026-11-01')
    browser.date('End date (exclusive)', '2026-12-01')
    browser.metric('metric-approved', '3')
    browser.wait(lambda: browser.js('return document.querySelectorAll(".recharts-surface").length >= 4;'), 'four charts')
    browser.metric('metric-spending', 'TND 124.300')
    browser.select('Chart currency', 'USD')
    browser.metric('metric-spending', 'USD 14.25')
    browser.click('Summary editor')
    browser.click('AI draft summary')
    browser.text('Template draft ready.')
    totals = browser.js('return arguments[0].value;', browser.field('Summary'))
    assert all(expected in totals for expected in ('124.300 TND', '1234.56 EUR', '14.25 USD')), totals
    report = 'Accountant review complete: five approved entries.'
    feedback = 'Keep original transport and supply receipts.'
    browser.fill('Summary', report)
    browser.fill('Client feedback', feedback)
    browser.click('Send summary')
    browser.text('Summary sent to Lina Ben Salem.')

    browser.call('POST', '/window', {'handle': client_window})
    browser.go(CLIENT + '/inbox')
    browser.click('Notifications (1 unread)')
    browser.click('Open summary')
    browser.text('Opened from notification')
    browser.text(report)
    browser.text(feedback)
    browser.click('Mark as read')
    browser.wait(lambda: 'Mark as read' not in browser.js('return document.body.innerText;'), 'summary marked read')
    print('PASS: approved-only charts, draft and edited summary, client notification and read acknowledgement.', flush=True)


if __name__ == '__main__':
    current = Browser()
    try:
        demo(current)
    finally:
        current.close()
