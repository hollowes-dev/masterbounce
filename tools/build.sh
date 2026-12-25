set -e
V=$(node -p "require('/home/claude/masterbounce/package.json').version");cd /home/claude/masterbounce
for f in boot.js updater.js detect.js outbox.js main.js preload.js job.js util.js audio.js zip.js ptsl.proto engines ui; do rm -rf /tmp/b/src/$f; cp -r $f /tmp/b/src/; done
sed -i "s/\"version\": *\"[0-9.]*\"/\"version\": \"$V\"/;s/\"main\": *\"main.js\"/\"main\": \"boot.js\"/" /tmp/b/src/package.json;sed -i "s/appVersion:'[0-9.]*',buildVersion:'[0-9.]*'/appVersion:'$V',buildVersion:'$V'/" /tmp/b/pack.js
node /tmp/b/pack.js 2>&1 | tail -1
/tmp/t/apple-codesign-0.29.0-x86_64-unknown-linux-musl/rcodesign sign "/tmp/b/out/Master Bounce-darwin-x64/Master Bounce.app" 2>&1 | tail -1
python3 /tmp/b/dmg.py
