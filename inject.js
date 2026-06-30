(function () {
  // Dispatches a CustomEvent to transmit intercepted data to the content script
  function dispatchInterceptedData(url, data) {
    window.dispatchEvent(new CustomEvent('GrokApiDataIntercepted', {
      detail: { url, responseData: data }
    }));
  }

  // Intercept the global window.fetch function
  const originalFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await originalFetch.apply(this, args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      // Identify Grok conversation JSON queries
      if (url.includes('GrokConversationItemsByRestId')) {
        const clone = response.clone();
        const data = await clone.json();
        // Dispatch data to the extension's content script
        dispatchInterceptedData(url, data);
      }
    } catch (e) {
      console.error('[GrokExtractor Injection] Fetch intercept error:', e);
    }
    return response;
  };

  // Intercept the XMLHttpRequest (XHR) prototype functions
  const originalXhrOpen = XMLHttpRequest.prototype.open;
  const originalXhrSend = XMLHttpRequest.prototype.send;

  // Cache request URL in XHR instances during initialization
  XMLHttpRequest.prototype.open = function (method, url) {
    this._grokUrl = url;
    return originalXhrOpen.apply(this, arguments);
  };

  // Override send method to capture responses when they arrive
  XMLHttpRequest.prototype.send = function () {
    const xhr = this;
    const originalOnLoad = this.onload;

    // Capture data when request finishes loading
    this.onload = function () {
      try {
        // Intercept Grok API data and verify it hasn't been processed yet to avoid duplicate events
        if (xhr._grokUrl && xhr._grokUrl.includes('GrokConversationItemsByRestId') && !xhr._grokProcessed) {
          if (xhr.responseText) {
            xhr._grokProcessed = true; // Mark as processed to prevent double-dispatch from onreadystatechange
            const data = JSON.parse(xhr.responseText);
            dispatchInterceptedData(xhr._grokUrl, data);
          }
        }
      } catch (e) {
        console.error('[GrokExtractor Injection] XHR intercept error:', e);
      }
      if (originalOnLoad) {
        originalOnLoad.apply(this, arguments);
      }
    };

    const originalOnReadyStateChange = this.onreadystatechange;
    // Capture data as readyState state updates
    this.onreadystatechange = function () {
      try {
        // Capture data when request is completed successfully and not already processed
        if (xhr.readyState === 4 && xhr.status === 200) {
          if (xhr._grokUrl && xhr._grokUrl.includes('GrokConversationItemsByRestId') && !xhr._grokProcessed) {
            if (xhr.responseText) {
              xhr._grokProcessed = true; // Mark as processed to prevent double-dispatch from onload
              const data = JSON.parse(xhr.responseText);
              dispatchInterceptedData(xhr._grokUrl, data);
            }
          }
        }
      } catch (e) {
        console.error('[GrokExtractor Injection] XHR readyStateChange error:', e);
      }
      if (originalOnReadyStateChange) {
        originalOnReadyStateChange.apply(this, arguments);
      }
    };

    return originalXhrSend.apply(this, arguments);
  };

  console.log('[GrokExtractor] Page-level Fetch and XHR interceptors installed in MAIN world');
})();
