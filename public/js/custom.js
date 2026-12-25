(function () {
    var hoverDevices = window.matchMedia('(hover: hover) and (pointer: fine)');
    var closeTimers = new WeakMap();

    function findMenu(target) {
        return target instanceof Element ? target.closest('.icon-menu-wrap') : null;
    }

    function clearCloseTimer(menu) {
        var timer = closeTimers.get(menu);
        if (timer !== undefined) {
            window.clearTimeout(timer);
            closeTimers.delete(menu);
        }
    }

    function closeOtherMenus(activeMenu) {
        document.querySelectorAll('.icon-menu-wrap[open]').forEach(function (menu) {
            if (menu !== activeMenu) {
                clearCloseTimer(menu);
                menu.open = false;
            }
        });
    }

    function scheduleClose(menu) {
        clearCloseTimer(menu);
        closeTimers.set(menu, window.setTimeout(function () {
            menu.open = false;
            closeTimers.delete(menu);
        }, 300));
    }

    function closeAllMenus() {
        closeOtherMenus(null);
    }

    document.addEventListener('pointerover', function (event) {
        if (event.pointerType !== 'mouse' || !hoverDevices.matches) {
            return;
        }

        var menu = findMenu(event.target);
        if (!menu) {
            return;
        }

        clearCloseTimer(menu);
        if (menu.contains(event.relatedTarget)) {
            return;
        }

        closeOtherMenus(menu);
        menu.open = true;
    });

    document.addEventListener('pointerout', function (event) {
        if (event.pointerType !== 'mouse' || !hoverDevices.matches) {
            return;
        }

        var menu = findMenu(event.target);
        if (menu && !menu.contains(event.relatedTarget)) {
            scheduleClose(menu);
        }
    });

    document.addEventListener('click', function (event) {
        var menu = findMenu(event.target);
        var summary = event.target instanceof Element
            ? event.target.closest('.icon-menu-wrap > summary')
            : null;

        if (!menu) {
            closeAllMenus();
            return;
        }

        if (!summary) {
            return;
        }

        closeOtherMenus(menu);

        if (hoverDevices.matches && event.detail > 0 && menu.open) {
            event.preventDefault();
        }
    }, true);
}());

(function () {
    function initializeScrollProgress() {
        var progress = document.createElement('div');
        progress.className = 'scroll-progress';
        progress.setAttribute('aria-hidden', 'true');
        document.body.appendChild(progress);

        function updateProgress() {
            var maxScroll = document.documentElement.scrollHeight - window.innerHeight;
            var fraction = maxScroll > 0 ? Math.min(window.scrollY / maxScroll, 1) : 0;
            progress.style.transform = 'scaleX(' + fraction + ')';
        }

        window.addEventListener('scroll', updateProgress, { passive: true });
        window.addEventListener('resize', updateProgress);
        updateProgress();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeScrollProgress, { once: true });
    } else {
        initializeScrollProgress();
    }
}());
