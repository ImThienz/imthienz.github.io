(function () {
    'use strict';

    var iterations = 600000;
    var form = document.getElementById('unlock-form');
    var input = document.getElementById('unlock-passphrase');
    var submit = document.getElementById('unlock-submit');
    var status = document.getElementById('unlock-status');
    var screen = document.getElementById('unlock-screen');
    var contentContainer = document.getElementById('protected-content');
    var encryptedFileCountStatus = document.getElementById('encrypted-file-count');
    var encryptedBundlesPromise;

    function decodeBase64(value) {
        var binary = window.atob(value);
        var bytes = new Uint8Array(binary.length);
        for (var index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return bytes;
    }

    function isEncryptedBundle(payload) {
        if (!payload || payload.ready !== true || payload.version !== 1 ||
                payload.kdf !== 'PBKDF2-SHA-256' || payload.iterations !== iterations ||
                typeof payload.salt !== 'string' || typeof payload.iv !== 'string' ||
                typeof payload.ciphertext !== 'string') {
            return false;
        }

        try {
            return decodeBase64(payload.salt).length === 16 &&
                decodeBase64(payload.iv).length === 12 &&
                decodeBase64(payload.ciphertext).length > 16;
        } catch (error) {
            if (error.name === 'InvalidCharacterError') {
                return false;
            }
            throw error;
        }
    }

    async function fetchEncryptedBundles() {
        var response = await fetch(
                'https://api.github.com/repos/ImThienz/imthienz.github.io/contents/public/data?ref=master',
                { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' }
            );
        if (!response.ok) {
            throw new Error('GitHub API returns HTTP ' + response.status + '.');
        }

        var entries = await response.json();
        if (!Array.isArray(entries)) {
            throw new Error('GitHub API returns an invalid file list.');
        }

        var jsonFiles = entries.filter(function (entry) {
            return entry.type === 'file' && /\.json$/i.test(entry.name) && entry.download_url;
        });
        var bundles = await Promise.all(jsonFiles.map(async function (entry) {
            var fileResponse = await fetch(entry.download_url, { cache: 'no-store' });
            if (!fileResponse.ok) {
                throw new Error('Unable to check "' + entry.name + '" (HTTP ' + fileResponse.status + ').');
            }

            var fileContents = await fileResponse.text();
            var payload;
            try {
                payload = JSON.parse(fileContents);
            } catch (error) {
                if (error instanceof SyntaxError) {
                    return null;
                }
                throw error;
            }
            return isEncryptedBundle(payload) ? { name: entry.name, payload: payload } : null;
        }));
        return bundles.filter(Boolean);
    }

    function getEncryptedBundles() {
        if (!encryptedBundlesPromise) {
            encryptedBundlesPromise = fetchEncryptedBundles();
        }
        return encryptedBundlesPromise;
    }

    async function updateEncryptedFileCount() {
        try {
            var bundles = await getEncryptedBundles();
            encryptedFileCountStatus.textContent = 'There are currently ' + bundles.length + ' encrypted files.';
        } catch (error) {
            console.error(error);
            encryptedFileCountStatus.textContent = 'Unable to check the number of encrypted files: ' +
                (error.message || 'an error occurred.');
        }
    }

    function showSlides(container) {
        var slides = Array.prototype.slice.call(container.querySelectorAll('.story-slide'));
        var previous = container.querySelector('#prevBtn');
        var next = container.querySelector('#nextBtn');

        if (slides.length === 0 || !previous || !next) {
            return;
        }

        var current = 0;
        function displaySlide(index) {
            current = (index + slides.length) % slides.length;
            slides.forEach(function (slide, slideIndex) {
                slide.classList.toggle('active', slideIndex === current);
            });
        }

        previous.addEventListener('click', function () {
            displaySlide(current - 1);
        });
        next.addEventListener('click', function () {
            displaySlide(current + 1);
        });
        displaySlide(0);
    }

    updateEncryptedFileCount();

    async function decryptBundle(passphrase, payload) {
        if (!payload.ready) {
            throw new Error('The encrypted content package is not ready.');
        }
        if (payload.version !== 1 || payload.kdf !== 'PBKDF2-SHA-256' || payload.iterations !== iterations) {
            throw new Error('The content package is not in the supported format.');
        }

        var keyMaterial = await window.crypto.subtle.importKey(
            'raw',
            new TextEncoder().encode(passphrase),
            'PBKDF2',
            false,
            ['deriveKey']
        );
        var key = await window.crypto.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: decodeBase64(payload.salt),
                iterations: iterations,
                hash: 'SHA-256'
            },
            keyMaterial,
            { name: 'AES-GCM', length: 256 },
            false,
            ['decrypt']
        );
        var plaintext = await window.crypto.subtle.decrypt(
            {
                name: 'AES-GCM',
                iv: decodeBase64(payload.iv),
                tagLength: 128
            },
            key,
            decodeBase64(payload.ciphertext)
        );

        return JSON.parse(new TextDecoder().decode(plaintext));
    }

    async function decryptPayload(passphrase) {
        var bundles = await getEncryptedBundles();
        if (bundles.length === 0) {
            throw new Error('No valid encrypted content packages were found.');
        }

        for (var index = 0; index < bundles.length; index += 1) {
            try {
                return await decryptBundle(passphrase, bundles[index].payload);
            } catch (error) {
                if (error.name === 'OperationError') continue;
                throw new Error('Unable to decrypt "' + bundles[index].name + '": ' +
                    (error.message || 'an error occurred.'));
            }
        }

        var passphraseError = new Error('Incorrect passphrase for all encrypted files.');
        passphraseError.name = 'IncorrectPassphraseError';
        throw passphraseError;
    }

    function renderContent(payload) {
        if (typeof payload.html !== 'string' || !Array.isArray(payload.styles) || !payload.assets ||
                (payload.scripts !== undefined && (!Array.isArray(payload.scripts) ||
                    payload.scripts.some(function (source) { return typeof source !== 'string'; })))) {
            throw new Error('The decrypted content is invalid!');
        }

        var parsed = new DOMParser().parseFromString(payload.html, 'text/html');
        var main = parsed.querySelector('main');
        if (!main) {
            throw new Error('The decrypted content does not have a main section!');
        }

        main.querySelectorAll('img[src]').forEach(function (image) {
            var source = image.getAttribute('src');
            var asset = payload.assets[source];
            if (asset) {
                image.src = 'data:' + asset.mime + ';base64,' + asset.data;
            } else if (!/^(?:https?:|data:)/i.test(source)) {
                throw new Error('The image is not included in the encrypted content: ' + source);
            }
        });

        payload.styles.forEach(function (css) {
            var style = document.createElement('style');
            style.textContent = css;
            document.head.appendChild(style);
        });

        contentContainer.replaceChildren(main);
        showSlides(contentContainer);
        screen.hidden = true;
        contentContainer.hidden = false;

        (payload.scripts || []).forEach(function (source) {
            var script = document.createElement('script');
            script.textContent = source;
            document.body.appendChild(script);
        });
    }

    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        status.textContent = '';
        submit.disabled = true;
        submit.textContent = 'Decoding...';

        try {
            var payload = await decryptPayload(input.value);
            renderContent(payload);
        } catch (error) {
            if (error.name === 'IncorrectPassphraseError') {
                status.textContent = 'Incorrect passphrase!';
            } else {
                console.error(error);
                status.textContent = error.message || 'Unable to unlock content.';
            }
        } finally {
            input.value = '';
            submit.disabled = false;
            submit.textContent = 'Unlock';
        }
    });
}());
