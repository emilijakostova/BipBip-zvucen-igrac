"""A page with a QR code that opens the game on a phone."""
import segno
from fastapi.responses import HTMLResponse
from fastapi.routing import APIRoute

PAGE = """<!doctype html>
<html lang="mk"><meta charset="utf-8"><title>Играј на телефон</title>
<style>
body {{ background: #06123a; color: #ffe14d; font: 700 1.5rem/1.5 Verdana, sans-serif; text-align: center; padding: 1rem; }}
svg {{ width: min(70vw, 50vh); height: auto; }}
a {{ color: #7fd4ff; }}
</style>
<h1>Играј на телефон</h1>
<p>Поврзи го телефонот на истиот Wi-Fi и скенирај со камерата:</p>
{qr}
<p>Или напиши во прелистувачот: {address}</p>
<p><a href="/">Играј на овој компјутер</a></p>
</html>"""


def add_phone_page(app, address):
    qr = segno.make(address).svg_inline(border=4, light="#ffffff", dark="#000000", omitsize=True)
    html = PAGE.format(qr=qr, address=address)

    def page():
        return HTMLResponse(html)

    # Placed first, because the React app answers every other address.
    app.router.routes.insert(0, APIRoute("/telefon", page, methods=["GET"]))