// Listen for clicks on the extension's toolbar action icon
chrome.action.onClicked.addListener((tab) => {
  // Only execute on Grok conversation pages
  if (tab.url && tab.url.startsWith('https://x.com/i/grok?conversation=')) {
    
    // Check if the content script is already injected and responding
    chrome.tabs.sendMessage(tab.id, { action: 'openSidebar' }, (response) => {
      
      // If content script is not injected yet (chrome.runtime.lastError), inject it programmatically
      if (chrome.runtime.lastError || !response) {
        
        // Inject marked library for markdown parsing and main content extractor script
        chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['lib/marked.min.js', 'content.js']
        }).then(() => {
          // Allow a brief delay for scripts to initialize before sending the open message
          setTimeout(() => {
            chrome.tabs.sendMessage(tab.id, { action: 'openSidebar' }).catch(() => {});
          }, 200);
        }).catch(err => {
          console.error('[GrokExtractor Background] Script injection failed:', err);
        });
      }
    });
  }
});
