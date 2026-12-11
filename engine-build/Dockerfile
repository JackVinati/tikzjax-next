# Reproducible build environment for the TikZ/TeX WebAssembly engine.
#
# Produces tex.wasm + core.dump (from drgrice1/web2js) and the gzipped tex_files + font set
# (from drgrice1/tikzjax), which together are the engine this plugin ships. See
# internal/DECISIONS.md D8 for why this is in scope rather than a black box.
#
# Build:  npm run engine:image
# Run:    npm run engine:build     (docker run, with engine-build/out mounted on /out)
#
# The TeX packages come from TeX Live as it was on one day, TEXLIVE_SNAPSHOT below, and the base image
# only has the compiler and the libraries: no TeX of Ubuntu's is installed, so a new Ubuntu does not
# move what the engine ships (internal/DECISIONS.md D47).

FROM ubuntu:26.04

# Node runs the engine BUILD only — web2js's tangle/compile/optimise/initex and tikzjax's font and
# tex_files pipeline — and none of it ships. It is pinned to an exact release, taken from
# nodejs.org's own archive and checked against its published SHA-256, the way bakoma.zip is below:
# that archive keeps every release forever, where a distribution repository drops old packages and
# would one day leave this image unbuildable. Exact, not a major, because BUILD-MANIFEST.txt records
# `node --version` and is committed — a floating major would surface every Node patch release as a
# change to the committed engine.
#
# 26, the current LTS. web2js's lockfile pins nan 2.22.0 for node-kpathsea, whose ScriptOrigin shim
# does not compile against the V8 in Node 24 and later (nodejs/nan#978), and web2js has had no commit
# since 2025-01, so the web2js step below puts a newer nan in its place. BUILD-MANIFEST.txt records
# `node --version`, so a bump ships in one commit with a rebuilt engine-build/out, or the Engine check
# reports an engine that changed while its inputs did not.
ARG NODE_VERSION=26.15.0
ARG NODE_SHA256=8cca2e7a67e8e7d21ba7929638b18c5ad1c77a3229c1105b687dd1522b7c3fc6

ENV DEBIAN_FRONTEND=noninteractive \
    DEBCONF_NONINTERACTIVE_SEEN=true \
    DEBCONF_NOWARNINGS=yes

# The toolchain. libkpathsea-dev is for node-kpathsea, web2js's native binding: TeX Live ships no
# development headers. python3 is for node-gyp, which compiles it.
RUN apt-get update \
    && apt-get install -y --no-install-recommends --no-install-suggests \
        ca-certificates curl git gnupg g++ make perl python3 unzip xz-utils \
        libkpathsea-dev \
    && apt-get clean && rm -rf /var/lib/apt/lists/* /tmp/*

RUN set -eu; \
    curl -fsSL "https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-x64.tar.xz" \
        -o /tmp/node.tar.xz; \
    echo "${NODE_SHA256}  /tmp/node.tar.xz" | sha256sum -c -; \
    tar -xJf /tmp/node.tar.xz -C /usr/local --strip-components=1 --no-same-owner; \
    rm /tmp/node.tar.xz; \
    [ "$(node --version)" = "v${NODE_VERSION}" ]

# --- TeX distribution -------------------------------------------------------------------------
# TeX Live on TEXLIVE_SNAPSHOT, from the daily archive of its repository. tlnet itself changes every
# day, so a build from it could not be repeated.
#
# The date says where to look and the two checksums say what must be there: the installer's, and the
# package database's, which holds the sha512 of every package, and tlmgr checks each download against
# it. So the whole distribution is pinned by content, and any other copy of the same day will do if
# this archive goes away: pass TEXLIVE_REPO.
#
# To move: change the date, take both sums from <repo>/install-tl-unx.tar.gz.sha512 and
# <repo>/tlpkg/texlive.tlpdb.sha512, rebuild, run collect-tex-files.sh, and read every difference in
# the golden corpus.
ARG TEXLIVE_SNAPSHOT=2026/12/09
ARG TEXLIVE_REPO=https://texlive.info/tlnet-archive/${TEXLIVE_SNAPSHOT}/tlnet
ARG TEXLIVE_INSTALLER_SHA512=69130c4a1f19b09eb8b1e3ac58665872bda616a18a309141ef2e90544b0c04a85a6f914517ddcea3cde01a752034dcc521acb21b2c5f19cbd2b08bc7c27ee1aa
ARG TEXLIVE_TLPDB_SHA512=8ef1759a4f6186834dc9a8a1f6bc9ba26d5b5f8b7a766cc4d73fb45958b2537e088c5e3fe8aa19fdf2ea11b6ccb2eaf9e9d0078b3812c430d13a31b41da4325b
ENV PATH="/usr/local/texlive/tl/bin/x86_64-linux:${PATH}"
COPY texlive.profile texlive-packages.txt /tmp/
RUN set -eu; \
    mkdir /tmp/install-tl; cd /tmp/install-tl; \
    curl -fsSL --retry 3 --retry-delay 2 "$TEXLIVE_REPO/install-tl-unx.tar.gz" -o install-tl.tar.gz; \
    echo "$TEXLIVE_INSTALLER_SHA512  install-tl.tar.gz" | sha512sum -c -; \
    curl -fsSL --retry 3 --retry-delay 2 "$TEXLIVE_REPO/tlpkg/texlive.tlpdb.xz" -o tlpdb.xz; \
    xz -dc tlpdb.xz > tlpdb; \
    echo "$TEXLIVE_TLPDB_SHA512  tlpdb" | sha512sum -c -; \
    tar -xzf install-tl.tar.gz --strip-components=1 --no-same-owner; \
    ./install-tl --no-interaction --profile=/tmp/texlive.profile --repository="$TEXLIVE_REPO"; \
    tlmgr --repository="$TEXLIVE_REPO" install $(grep -v '^#' /tmp/texlive-packages.txt); \
    # What was installed is what the database checked above lists: the two downloaded it again.
    awk '/^name /{n=$2} /^revision /{print n, $2}' tlpdb | sort > wanted; \
    awk '/^name /{n=$2} /^revision /{print n, $2}' /usr/local/texlive/tl/tlpkg/texlive.tlpdb \
        | grep -v '^00texlive' | sort > installed; \
    if comm -23 installed wanted | grep .; then \
        echo "these are not the packages of $TEXLIVE_SNAPSHOT" >&2; exit 1; \
    fi; \
    # The hyphenation config opens with a comment that has the time it was written. The format reads it,
    # and the manifest has the hash of what the format reads, so every image had another hash.
    sed -i -E '1s/^(%|--) Generated by .*$/\1 Generated by TeX Live/' \
        /usr/local/texlive/tl/texmf-var/tex/generic/config/language.*; \
    if grep -rlE 'Generated by .* on ' /usr/local/texlive/tl/texmf-var/tex; then \
        echo "these have the time they were written" >&2; exit 1; \
    fi; \
    cd /; rm -rf /tmp/install-tl

# node-kpathsea is linked to Ubuntu's libkpathsea and runs inside node, so it would look for its
# configuration and its tree around /usr/local/bin/node. These two send it to the tree above, which
# tie, tangle and kpsewhich already use. TEXMFROOT in the environment wins over the one texmf.cnf
# works out from where the program is.
ENV TEXMFROOT=/usr/local/texlive/tl \
    TEXMFCNF=/usr/local/texlive/tl:/usr/local/texlive/tl/texmf-dist/web2c \
    TEXLIVE_SNAPSHOT=${TEXLIVE_SNAPSHOT}

# Upstream sources are cloned into the IMAGE, not on every run. Two reasons: a pinned ref that is
# re-fetched each build is not really pinned, and an anonymous clone is rate-limited — which is
# exactly how this build failed the first time it was run twice in one session. `docker run` is
# now fully offline. build-engine.sh asserts these SHAs against pins.env, so the two cannot drift.
ARG WEB2JS_REF=0114ef5905dc387b70e72c654bcedd3b52b29fad
ARG TIKZJAX_REF=461ac15f1c63351392115c4262d8179bc9922404

RUN git clone --quiet https://github.com/drgrice1/web2js.git /opt/src/web2js \
    && git -C /opt/src/web2js checkout --quiet "$WEB2JS_REF" \
    && git clone --quiet https://github.com/drgrice1/tikzjax.git /opt/src/tikzjax \
    && git -C /opt/src/tikzjax checkout --quiet "$TIKZJAX_REF"

# npm dependencies and the font archive are baked in too, so a build needs no registry, no CTAN
# mirror and no GitHub — `docker run` is entirely offline and therefore actually reproducible.
#
# node-kpathsea, the one native module, is compiled apart, after nan 2.30.0 has taken the place of the
# 2.22.0 in web2js's lockfile, which Node 24 and later refuse. In that order because a plain `npm ci`
# compiles it against 2.22.0 and fails before anything can replace it, and an `overrides` entry makes
# `npm ci` refuse the lockfile. nan is headers only, inside the ^2.19.0 node-kpathsea asks for, and
# pinned by npm's integrity as binaryen is below. `nodedir` is the Node unpacked above, whose headers
# node-gyp would otherwise download.
ARG NAN_VERSION=2.30.0
ARG NAN_INTEGRITY=sha512-P5mokDkSvCGBz6mZDD/2l+w9QoICRXdCyZ9ONGmTePr40oihJg3Kpn0YU3twKd6PJnwSlLBWNQeOT6yWEV2c4A==
RUN set -eu; \
    cd /opt/src/web2js; \
    npm ci --ignore-scripts --no-audit --no-fund; \
    curl -fsSL --retry 3 --retry-delay 2 \
        "https://registry.npmjs.org/nan/-/nan-${NAN_VERSION}.tgz" -o /tmp/nan.tgz; \
    got=$(node -e 'const c = require("crypto"), fs = require("fs"); \
        process.stdout.write("sha512-" + c.createHash("sha512").update(fs.readFileSync(process.argv[1])).digest("base64"))' \
        /tmp/nan.tgz); \
    [ "$got" = "$NAN_INTEGRITY" ] \
        || { echo "nan ${NAN_VERSION} is ${got}, not the published ${NAN_INTEGRITY}" >&2; exit 1; }; \
    rm -rf node_modules/nan; mkdir node_modules/nan; \
    tar -xzf /tmp/nan.tgz -C node_modules/nan --strip-components=1 --no-same-owner; \
    rm /tmp/nan.tgz; \
    cd node_modules/node-kpathsea; \
    node /usr/local/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js rebuild --nodedir=/usr/local; \
    cd /opt/src/web2js; \
    node -e 'require("node-kpathsea")'
RUN cd /opt/src/tikzjax && npm ci --no-audit --no-fund

# bakoma.zip is the Computer Modern Type 1 set the font pipeline converts to WOFF2. It is pinned
# by CONTENT, not by URL: mirrors.ctan.org is a redirector, so the mirror you get depends on where
# the build runs — one of them serves a certificate chain the container cannot verify, which is how
# this failed on a GitHub runner while succeeding locally. Try mirrors in order, take the first
# whose bytes match the pin, fail if none do. A truncated or tampered mirror cannot get in either.
ARG BAKOMA_SHA256=6fb67f2fdaf5846fe81734d04d69096b847d2b41ca6da7923a9a73437e588734
RUN set -eu; \
    for url in \
        https://mirrors.ctan.org/fonts/cm/ps-type1/bakoma.zip \
        https://ctan.math.illinois.edu/fonts/cm/ps-type1/bakoma.zip \
        https://mirrors.mit.edu/CTAN/fonts/cm/ps-type1/bakoma.zip \
        https://ftp.fau.de/ctan/fonts/cm/ps-type1/bakoma.zip \
        https://mirror.las.iastate.edu/tex-archive/fonts/cm/ps-type1/bakoma.zip ; do \
        echo "bakoma: $url"; \
        curl -fsSL --retry 3 --retry-delay 2 --max-time 600 "$url" -o /opt/src/bakoma.zip || continue; \
        if echo "$BAKOMA_SHA256  /opt/src/bakoma.zip" | sha256sum -c - >/dev/null 2>&1; then break; fi; \
        echo "bakoma: wrong checksum from $url, trying the next mirror" >&2; \
        rm -f /opt/src/bakoma.zip; \
    done; \
    echo "$BAKOMA_SHA256  /opt/src/bakoma.zip" | sha256sum -c -

# binaryen 132's wasm-opt, which optimises the compiled engine (build-engine.sh; internal/DECISIONS.md
# D27). web2js keeps the binaryen 99 its lockfile pins for compiling TeX; only the optimisation step
# uses this one. It is npm's tarball, pinned by the integrity npm publishes for it
# (`npm view binaryen@132.0.0 dist.integrity`) and checked before anything unpacks it, so the
# registry cannot hand over different bytes under the same version, as bakoma.zip and Node are
# pinned above. It has no dependencies, so it is unpacked where npm would put it rather than
# installed: no resolution, no lifecycle scripts.
ARG BINARYEN_VERSION=132.0.0
ARG BINARYEN_INTEGRITY=sha512-4Usg7yEvwO3FMso3Oov6qkOOHSod1IEv+boKkh77kTljM+eNBouqCTbqWswGzbG+vDNO/b/v2C4gfEh1WgB9Lg==
RUN set -eu; \
    curl -fsSL --retry 3 --retry-delay 2 \
        "https://registry.npmjs.org/binaryen/-/binaryen-${BINARYEN_VERSION}.tgz" -o /tmp/binaryen.tgz; \
    got=$(node -e 'const c = require("crypto"), fs = require("fs"); \
        process.stdout.write("sha512-" + c.createHash("sha512").update(fs.readFileSync(process.argv[1])).digest("base64"))' \
        /tmp/binaryen.tgz); \
    [ "$got" = "$BINARYEN_INTEGRITY" ] \
        || { echo "binaryen ${BINARYEN_VERSION} is ${got}, not the published ${BINARYEN_INTEGRITY}" >&2; exit 1; }; \
    mkdir -p /opt/binaryen/node_modules/binaryen; \
    tar -xzf /tmp/binaryen.tgz -C /opt/binaryen/node_modules/binaryen --strip-components=1 --no-same-owner; \
    rm /tmp/binaryen.tgz; \
    [ "$(node -p "require('/opt/binaryen/node_modules/binaryen/package.json').version")" = "${BINARYEN_VERSION}" ]; \
    node /opt/binaryen/node_modules/binaryen/bin/wasm-opt --version

COPY pins.env tex-files.extra.json tex-files.collected.json build-engine.sh collect-tex-files.sh \
     pgf-driver.def rsfs-faces.mjs /opt/engine-build/
# Our replacements for three files of web2js's compiler, which build-engine.sh puts in place of
# web2js's own after checking those are the ones they were written against (D27).
COPY web2js-codegen/ /opt/engine-build/web2js-codegen/
# Our change files to TeX, which build-engine.sh applies after web2js's (internal/DECISIONS.md D16).
COPY changes/ /opt/engine-build/changes/
RUN chmod +x /opt/engine-build/build-engine.sh /opt/engine-build/collect-tex-files.sh

WORKDIR /opt/engine-build
CMD ["/opt/engine-build/build-engine.sh"]
