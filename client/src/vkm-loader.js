
(function () {
  const loaderHTML = `
    <div id="vkm-loader" role="status" aria-label="Loading VKM Portfolio">
      <div class="vkm-loader-inner">
        <svg width="96" height="62" viewBox="0 0 180 115"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true">

          <polygon class="vkm-part vkm-v"
            points="12,12 27,12 72,91 89,61 97,75 81,103 64,103"
            fill="var(--vkm-sage)" />

          <polygon class="vkm-part vkm-k1"
            points="67,12 81,12 81,75 86,66 91,75 77,98 67,82"
            fill="var(--vkm-ink)" />

          <polygon class="vkm-part vkm-k2"
            points="115,12 131,12 105,58 131,103 115,103 89,58"
            fill="var(--vkm-ink)" />

          <polygon class="vkm-part vkm-m"
            points="122,44 135,44 144,60 165,12 180,12 180,103 166,103 166,38 143,86"
            fill="var(--vkm-terracotta)" />
        </svg>

        <div class="vkm-loader-track">
          <div class="vkm-loader-bar"></div>
        </div>
      </div>
    </div>

    <div id="vkm-refresh-notice" role="status">
      <button type="button" aria-label="Close notification">
        &times;
      </button>
      Please refresh the page if any error appears.
    </div>
  `;

  document.body.insertAdjacentHTML("afterbegin", loaderHTML);

  const notice = document.getElementById("vkm-refresh-notice");

  notice.querySelector("button").addEventListener("click", () => {
    notice.remove();
  });

  const startTime = Date.now();
  const minDisplayMs = 950;
  const maxWaitMs = 5000;
  let dismissed = false;

  function hideLoader() {
    if (dismissed) return;
    dismissed = true;

    const loader = document.getElementById("vkm-loader");
    const notification = document.getElementById("vkm-refresh-notice");

    const elapsed = Date.now() - startTime;
    const remaining = Math.max(0, minDisplayMs - elapsed);

    setTimeout(() => {
      loader?.classList.add("is-hidden");
      notification?.remove();

      setTimeout(() => loader?.remove(), 500);
    }, remaining);
  }

  window.addEventListener("load", hideLoader);
  setTimeout(hideLoader, maxWaitMs);
})();
