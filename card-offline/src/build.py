# Builds the single-file offline viewer: python3 card-offline/src/build.py
import subprocess, pathlib, sys
here = pathlib.Path(__file__).resolve().parent
esb = sys.argv[1] if len(sys.argv) > 1 else 'npx esbuild'
css = (here / '../../card-site/public/css/site.css').read_text()
js = subprocess.run(f'{esb} {here/"app.js"} --bundle --format=iife --minify --loader:.jpg=dataurl --target=es2020',
                    shell=True, check=True, capture_output=True, text=True).stdout
js = js.replace('</script', '<\\/script')
html = (here / 'index.html').read_text().replace('/*SITE_CSS*/', css).replace('/*APP_JS*/', js)
out = here.parent / 'Card Viewer.html'
out.write_text(html)
print(out, round(len(html) / 1e6, 2), 'MB')
