(function () {
    'use strict';

    // Check if already initialized
    if (window.GrokExtractorInitialized) {
        return;
    }
    window.GrokExtractorInitialized = true;

    // Extracts the conversation ID from a request URL or its variables query parameter
    function extractConvId(url) {
        if (!url) return null;
        try {
            // Supply default origin for relative URLs
            const urlObj = new URL(url, 'https://x.com');
            const variablesParam = urlObj.searchParams.get('variables');
            
            // Attempt to parse RestId from variables JSON
            if (variablesParam) {
                const parsed = JSON.parse(variablesParam);
                if (parsed && parsed.restId) {
                    return parsed.restId;
                }
            }
            
            // Fall back to checking direct conversation query parameter
            const convParam = urlObj.searchParams.get('conversation');
            if (convParam) return convParam;
        } catch (e) {
            console.warn('[GrokExtractor] Failed to parse URL parameter:', e);
        }
        return null;
    }

    // Listen for intercepted data from the main world
    // Listens for intercepted API data events from the MAIN world page context
    window.addEventListener('GrokApiDataIntercepted', (event) => {
        const { url, responseData } = event.detail;
        console.log('[GrokExtractor] Received Intercepted API Data in Content Script:', responseData);
        console.log('[GrokExtractor] API URL:', url);

        const restId = extractConvId(url);
        if (restId) {
            // Check if conversation has switched to reset previous state
            if (window.__GROK_CONV_ID__ !== restId) {
                console.log(`[GrokExtractor] API detected conversation change to ${restId}. Resetting old session.`);
                window.__GROK_DATA__ = [];
                window.__GROK_API_URLS__ = [];
                window.__GROK_CONV_ID__ = restId;
                
                if (window.grokExtractorInstance) {
                    window.grokExtractorInstance.currentHtml = '';
                    window.grokExtractorInstance.allContent = '';
                }

                // Clear previous DOM contents
                const mdArea = document.getElementById('mdArea');
                if (mdArea) mdArea.value = '';
                const previewArea = document.getElementById('previewArea');
                if (previewArea) previewArea.innerHTML = '';

                // Hide generated card panels
                const resultSection = document.getElementById('resultSection');
                if (resultSection) resultSection.classList.add('hidden');
                
                const markdownCard = document.getElementById('markdownCard');
                if (markdownCard) markdownCard.classList.add('hidden');
                const htmlCard = document.getElementById('htmlCard');
                if (htmlCard) htmlCard.classList.add('hidden');
                const regenerateBtn = document.getElementById('regenerateBtn');
                if (regenerateBtn) regenerateBtn.classList.add('hidden');
                const errorSection = document.getElementById('errorSection');
                if (errorSection) errorSection.classList.add('hidden');
                const progressSection = document.getElementById('progressSection');
                if (progressSection) progressSection.classList.add('hidden');
            }
        }

        if (!window.__GROK_DATA__) {
            window.__GROK_DATA__ = [];
        }
        if (!window.__GROK_API_URLS__) {
            window.__GROK_API_URLS__ = [];
        }

        // Store data (support pagination)
        window.__GROK_DATA__.push(responseData);
        window.__GROK_API_URLS__.push(url);

        console.log('[GrokExtractor] Total intercepted pages:', window.__GROK_DATA__.length);

        // Dynamically update UI if extractor is active
        if (window.grokExtractorInstance) {
            window.grokExtractorInstance.updateUIFromData();
        }
    });

    class GrokExtractor {
        constructor() {
            this.allContent = '';
            this.currentHtml = '';
            window.grokExtractorInstance = this;
            this.lastConvId = this.getConversationId();
            
            // Start URL polling check
            this.urlCheckInterval = setInterval(() => {
                this.checkUrlChange();
            }, 1000);
        }

        // Periodically checks if the page URL conversation parameter has shifted
        checkUrlChange() {
            const currentConvId = this.getConversationId();
            if (currentConvId !== this.lastConvId) {
                console.log(`[GrokExtractor] Conversation change detected: from ${this.lastConvId} to ${currentConvId}`);
                this.lastConvId = currentConvId;
                
                // Reset session only when the new ID diverges from current intercept ID
                if (currentConvId !== window.__GROK_CONV_ID__) {
                    // Empty stored cache variables
                    window.__GROK_DATA__ = [];
                    window.__GROK_API_URLS__ = [];
                    window.__GROK_CONV_ID__ = currentConvId;
                    this.currentHtml = '';
                    this.allContent = '';

                    // Clear HTML display nodes
                    const mdArea = document.getElementById('mdArea');
                    if (mdArea) mdArea.value = '';
                    const previewArea = document.getElementById('previewArea');
                    if (previewArea) previewArea.innerHTML = '';
                    
                    // Hide output container panels
                    const resultSection = document.getElementById('resultSection');
                    if (resultSection) resultSection.classList.add('hidden');

                    const markdownCard = document.getElementById('markdownCard');
                    if (markdownCard) markdownCard.classList.add('hidden');
                    const htmlCard = document.getElementById('htmlCard');
                    if (htmlCard) htmlCard.classList.add('hidden');
                    const regenerateBtn = document.getElementById('regenerateBtn');
                    if (regenerateBtn) regenerateBtn.classList.add('hidden');
                    
                    const errorSection = document.getElementById('errorSection');
                    if (errorSection) errorSection.classList.add('hidden');

                    const progressSection = document.getElementById('progressSection');
                    if (progressSection) progressSection.classList.add('hidden');

                    // Show the 'NEW' session indicator badge
                    const newBadge = document.getElementById('newBadge');
                    if (newBadge) {
                        newBadge.classList.remove('hidden');
                    }
                    
                    this.updateUIFromData();
                }
            }
        }

        async initializeSidebar() {
            await this.injectSidebar();
            await this.delay(300);
            this.setupSidebarEvents();
            this.updateUIFromData();
        }

        getConversationId() {
            // 1. Try URL parameters of the current page first
            let convId = new URLSearchParams(window.location.search).get('conversation');
            if (convId) return convId;

            // 2. If not in page URL, try to parse from the intercepted API URLs
            if (window.__GROK_API_URLS__ && window.__GROK_API_URLS__.length > 0) {
                for (const url of window.__GROK_API_URLS__) {
                    const parsedId = extractConvId(url);
                    if (parsedId) return parsedId;
                }
            }

            // 3. Fallback to parsing from location hash or other place
            const hashMatch = window.location.hash.match(/conversation=(\d+)/);
            if (hashMatch) return hashMatch[1];

            return null;
        }

        // Renders the sidebar's overall UI and visibility states based on captured data
        updateUIFromData() {
            // Retrieve current conversation ID
            const convId = this.getConversationId();
            const convSpan = document.getElementById('detectedConvId');
            if (convSpan) {
                convSpan.textContent = convId ? convId : 'Not detected';
            }

            // Retrieve count of turns parsed from intercepted API results
            const interceptedCountSpan = document.getElementById('interceptedCount');
            const hasData = window.__GROK_DATA__ && window.__GROK_DATA__.length > 0;
            const count = hasData ? this.extractUniqueMessages(window.__GROK_DATA__).length : 0;
            if (interceptedCountSpan) {
                interceptedCountSpan.textContent = count;
            }

            const scanningCard = document.getElementById('scanningCard');
            const detectionCard = document.getElementById('detectionCard');
            const statusSection = document.getElementById('statusSection');
            const statusDot = document.getElementById('statusDot');
            const detectionDetails = document.getElementById('detectionDetails');
            const newBadge = document.getElementById('newBadge');
            const resultSection = document.getElementById('resultSection');

            // Hide the 'NEW' session indicator badge once first API page loads
            if (hasData && newBadge) {
                newBadge.classList.add('hidden');
            }

            if (hasData) {
                // Show detection card, hide scanning loader
                if (scanningCard) scanningCard.classList.add('hidden');
                if (detectionCard) detectionCard.classList.remove('hidden');

                // Determine whether extraction has successfully completed and rendered
                const hasResults = this.currentHtml && this.currentHtml.trim().length > 0;
                if (hasResults) {
                    // Hide Generate button section and reveal generated result cards
                    if (statusSection) statusSection.classList.add('hidden');
                    if (resultSection) {
                        resultSection.classList.remove('hidden');
                        
                        const markdownCard = document.getElementById('markdownCard');
                        const htmlCard = document.getElementById('htmlCard');
                        const regenerateBtn = document.getElementById('regenerateBtn');
                        if (markdownCard) markdownCard.classList.remove('hidden');
                        if (htmlCard) htmlCard.classList.remove('hidden');
                        if (regenerateBtn) regenerateBtn.classList.remove('hidden');
                    }
                } else {
                    // Reveal Generate button section and hide result card panels
                    if (statusSection) statusSection.classList.remove('hidden');
                    if (resultSection) resultSection.classList.add('hidden');
                    
                    const extractBtn = document.getElementById('extractBtn');
                    if (extractBtn) {
                        extractBtn.disabled = false;
                    }
                }

                // Show active green pulsing status indicator
                if (statusDot) {
                    statusDot.className = 'pulsing-green';
                }
                if (detectionCard) {
                    detectionCard.style.borderColor = '#10b981';
                }
                if (detectionDetails) {
                    detectionDetails.textContent = 'Ready to generate.';
                    detectionDetails.style.color = '#10b981';
                }
            } else {
                // Show scanning loader, hide detection cards
                if (scanningCard) scanningCard.classList.remove('hidden');
                if (detectionCard) detectionCard.classList.add('hidden');
                
                // Toggle action sections when no conversation is active
                const hasResults = this.currentHtml && this.currentHtml.trim().length > 0;
                if (hasResults) {
                    if (statusSection) statusSection.classList.add('hidden');
                    if (resultSection) {
                        resultSection.classList.remove('hidden');
                        
                        const markdownCard = document.getElementById('markdownCard');
                        const htmlCard = document.getElementById('htmlCard');
                        const regenerateBtn = document.getElementById('regenerateBtn');
                        if (markdownCard) markdownCard.classList.remove('hidden');
                        if (htmlCard) htmlCard.classList.remove('hidden');
                        if (regenerateBtn) regenerateBtn.classList.remove('hidden');
                    }
                } else {
                    if (statusSection) statusSection.classList.remove('hidden');
                    if (resultSection) resultSection.classList.add('hidden');
                    
                    // Keep the Generate button disabled until API requests load
                    const extractBtn = document.getElementById('extractBtn');
                    if (extractBtn) {
                        extractBtn.disabled = true;
                    }
                }

                // Show orange waiting status indicator
                if (statusDot) {
                    statusDot.className = 'pulsing-orange';
                }
                if (detectionCard) {
                    detectionCard.style.borderColor = '#f5a623';
                }
                if (detectionDetails) {
                    detectionDetails.textContent = 'Waiting for Grok\'s API requests to load...';
                    detectionDetails.style.color = '#8899a6';
                }
            }
        }

        async injectSidebar() {
            const existingSidebar = document.getElementById('grokSidebarContainer');
            if (existingSidebar) {
                existingSidebar.remove();
            }

            try {
                // Fetch sidebar HTML
                const response = await fetch(chrome.runtime.getURL('sidebar/sidebar.html'));
                const html = await response.text();

                // Create container
                const container = document.createElement('div');
                container.id = 'grokSidebarContainer';
                container.innerHTML = html;

                document.body.appendChild(container);
            } catch (error) {
                console.error('[GrokExtractor] Failed to inject sidebar:', error);
            }
        }

        toggleSidebar() {
            const sidebar = document.getElementById('grokSidebar');
            if (sidebar) {
                sidebar.classList.toggle('open');
            }
        }

        openSidebar() {
            const sidebar = document.getElementById('grokSidebar');
            if (sidebar) {
                sidebar.classList.add('open');
            }
        }

        // Copies the extracted Markdown text to the clipboard with visual success indicators
        async copyMdToClipboard() {
            const mdArea = document.getElementById('mdArea');
            if (!mdArea || !mdArea.value || mdArea.value === 'No Markdown extracted yet...') return;
            try {
                // Write text content to the clipboard
                await navigator.clipboard.writeText(mdArea.value);
                this.showToast('Markdown copied to clipboard!');

                const copyMdBtn = document.getElementById('copyMdBtn');
                if (copyMdBtn) {
                    const originalHtml = copyMdBtn.innerHTML;
                    // Trigger checkmark state class
                    copyMdBtn.classList.add('copied');
                    copyMdBtn.innerHTML = `
                        <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                        <span>Copied</span>
                    `;
                    // Restore original HTML after 1.8 seconds timeout
                    setTimeout(() => {
                        copyMdBtn.classList.remove('copied');
                        copyMdBtn.innerHTML = originalHtml;
                    }, 1800);
                }
            } catch (err) {
                console.error('[GrokExtractor] Copy Markdown failed:', err);
                this.showToast('Copy failed');
            }
        }

        downloadMd() {
            const mdArea = document.getElementById('mdArea');
            if (!mdArea || !mdArea.value || mdArea.value === 'No Markdown extracted yet...') return;
            try {
                const blob = new Blob([mdArea.value], { type: 'text/markdown' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'grok-conversation.md';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
                this.showToast('Markdown file downloaded!');
            } catch (err) {
                console.error('[GrokExtractor] Download Markdown failed:', err);
            }
        }

        async setupSidebarEvents() {
            const extractBtn = document.getElementById('extractBtn');
            if (extractBtn) {
                extractBtn.addEventListener('click', async () => {
                    await this.handleExtractClick();
                });
            }

            const regenerateBtn = document.getElementById('regenerateBtn');
            if (regenerateBtn) {
                regenerateBtn.addEventListener('click', async () => {
                    await this.handleExtractClick();
                });
            }

            const closeBtn = document.getElementById('closeSidebar');
            if (closeBtn) {
                closeBtn.addEventListener('click', () => {
                    this.closeSidebar();
                });
            }

            // HTML Actions
            const copyBtn = document.getElementById('copyBtn');
            if (copyBtn) {
                copyBtn.addEventListener('click', () => {
                    this.copyToClipboard();
                });
            }

            const downloadBtn = document.getElementById('downloadBtn');
            if (downloadBtn) {
                downloadBtn.addEventListener('click', () => {
                    this.downloadHtml();
                });
            }

            // Markdown Actions
            const copyMdBtn = document.getElementById('copyMdBtn');
            if (copyMdBtn) {
                copyMdBtn.addEventListener('click', () => {
                    this.copyMdToClipboard();
                });
            }

            const downloadMdBtn = document.getElementById('downloadMdBtn');
            if (downloadMdBtn) {
                downloadMdBtn.addEventListener('click', () => {
                    this.downloadMd();
                });
            }
        }

        closeSidebar() {
            const sidebar = document.getElementById('grokSidebar');
            if (sidebar) {
                sidebar.classList.remove('open');
            }
        }

        // Triggers the conversation parsing, converts it, and handles UI loading state transitions
        async handleExtractClick() {
            const progressSection = document.getElementById('progressSection');
            if (progressSection) progressSection.classList.remove('hidden');
            const errorSection = document.getElementById('errorSection');
            if (errorSection) errorSection.classList.add('hidden');

            // Hide Markdown & HTML cards and result section during generation
            const markdownCard = document.getElementById('markdownCard');
            if (markdownCard) markdownCard.classList.add('hidden');
            const htmlCard = document.getElementById('htmlCard');
            if (htmlCard) htmlCard.classList.add('hidden');
            const resultSection = document.getElementById('resultSection');
            if (resultSection) resultSection.classList.add('hidden');

            // Show spinner and disable the Generate button
            const extractBtn = document.getElementById('extractBtn');
            let originalBtnHtml = '';
            if (extractBtn) {
                originalBtnHtml = extractBtn.innerHTML;
                extractBtn.disabled = true;
                extractBtn.innerHTML = `
                    <svg class="animate-spin" style="margin-right: 8px; display: inline-block; vertical-align: middle;" xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
                    <span>Generating...</span>
                `;
            }

            try {
                // Check if we have intercepted API data
                if (window.__GROK_DATA__ && window.__GROK_DATA__.length > 0) {
                    console.log('[GrokExtractor] Using intercepted API data');
                    this.updateProgress('Converting API data...');
                    // Add a tiny delay to make the state transition smooth and visible
                    await this.delay(600);

                    const html = this.convertApiDataToHtml(window.__GROK_DATA__);

                    if (html && html.trim().length > 0) {
                        this.updateProgress('Conversion completed!');
                        await this.delay(200);

                        const mdArea = document.getElementById('mdArea');
                        if (mdArea) {
                            mdArea.value = this.allContent || 'No Markdown extracted yet...';
                        }

                        const previewArea = document.getElementById('previewArea');
                        if (previewArea) previewArea.innerHTML = html;

                        this.currentHtml = html;

                        if (progressSection) progressSection.classList.add('hidden');
                        
                        // Update full UI to generated state
                        this.updateUIFromData();
                        return;
                    } else {
                        throw new Error('API data conversion returned empty content.');
                    }
                } else {
                    this.showError('No Grok API data intercepted yet. Please reload the page to allow the extension to capture the conversation data.');
                }
            } catch (error) {
                console.error('[GrokExtractor] API data conversion failed:', error);
                this.showError(error.message || 'Failed to convert API data.');
            } finally {
                // Restore original button state
                if (extractBtn) {
                    extractBtn.disabled = false;
                    extractBtn.innerHTML = originalBtnHtml;
                }
            }
        }

        // Renders error messages in the UI
        showError(message) {
            const progressSection = document.getElementById('progressSection');
            if (progressSection) progressSection.classList.add('hidden');
            const errorSection = document.getElementById('errorSection');
            if (errorSection) errorSection.classList.remove('hidden');
            const errorMsg = document.querySelector('.error-message');
            if (errorMsg) errorMsg.textContent = message;
        }



        updateProgress(text) {
            const progressText = document.querySelector('.progress-text');
            if (progressText) {
                progressText.textContent = text;
            }

            const match = text.match(/(\d+)\/(\d+)/);
            if (match) {
                const current = parseInt(match[1]);
                const total = parseInt(match[2]);
                const percentage = (current / total) * 100;
                const progressFill = document.querySelector('.progress-fill');
                if (progressFill) progressFill.style.width = `${percentage}%`;
            }
        }

        convertMarkdownToHtml(markdown) {
            let html = '';

            if (typeof marked === 'function') {
                html = marked(markdown);
            } else if (typeof marked === 'object' && marked.parse) {
                html = marked.parse(markdown);
            } else {
                html = `<p>${markdown.replace(/\n/g, '<br>')}</p>`;
            }

            return html;
        }

        extractUniqueMessages(apiDataArray) {
            if (!apiDataArray || apiDataArray.length === 0) return [];

            const messages = [];
            const seen = new Set();

            // Heuristic recursive search helper
            function findMessagesHeuristically(obj, results = []) {
                if (!obj || typeof obj !== 'object') return results;

                if (Array.isArray(obj)) {
                    for (const item of obj) {
                        findMessagesHeuristically(item, results);
                    }
                    return results;
                }

                let role = null;
                let text = null;

                // Look for role/sender and text/content keys
                for (const key in obj) {
                    if (Object.prototype.hasOwnProperty.call(obj, key)) {
                        const val = obj[key];
                        if (typeof val === 'string' && val.trim().length > 0) {
                            if (/^(sender|role|sender_type|messageSender|message_sender)$/i.test(key)) {
                                if (/^(user|grok|assistant|human|system|agent)$/i.test(val)) {
                                    role = val.trim();
                                }
                            } else if (/^(text|content|body|messageText|message_text|message)$/i.test(key)) {
                                text = val.trim();
                            }
                        }
                    }
                }

                if (role && text && text.length > 5) {
                    // Strip Grok inline rendering elements like citations
                    text = text.replace(/<grok:render[^>]*>[\s\S]*?<\/grok:render>/gi, '');
                    results.push({ role, text });
                } else {
                    // Recurse into nested objects
                    for (const key in obj) {
                        if (Object.prototype.hasOwnProperty.call(obj, key)) {
                            const val = obj[key];
                            if (val && typeof val === 'object') {
                                findMessagesHeuristically(val, results);
                            }
                        }
                    }
                }

                return results;
            }

            // Process pages in reverse order (older page fetched later, chronologically older goes first)
            for (let i = apiDataArray.length - 1; i >= 0; i--) {
                const pageData = apiDataArray[i];

                // Try path-based extraction first
                let pageMessages = [];
                try {
                    const items = pageData?.data?.grokConversationItemsByRestId?.items || pageData?.data?.grok_conversation_items_by_rest_id?.items;
                    if (Array.isArray(items)) {
                        // Process items in reverse order (API returns newest first, we want oldest first for chronological order)
                        for (let k = items.length - 1; k >= 0; k--) {
                            const item = items[k];
                            let role = item.sender_type || item.sender || item.role;
                            let text = typeof item.message === 'string' ? item.message : (item.text || item.content);

                            if (!role || !text) {
                                role = item.message?.sender || item.message?.role;
                                text = item.message?.text || item.message?.content;

                                if (!role || !text) {
                                    const contentObj = item.itemContent || item.content;
                                    if (contentObj) {
                                        role = contentObj.sender_type || contentObj.sender || contentObj.role || contentObj.grokMessage?.sender || contentObj.grokMessage?.role;
                                        text = typeof contentObj.message === 'string' ? contentObj.message : (contentObj.text || contentObj.content || contentObj.grokMessage?.text || contentObj.grokMessage?.content);
                                    }
                                }
                            }

                            if (role && text && typeof role === 'string' && typeof text === 'string') {
                                // Strip Grok inline rendering elements like citations
                                text = text.replace(/<grok:render[^>]*>[\s\S]*?<\/grok:render>/gi, '');
                                pageMessages.push({ role: role.trim(), text: text.trim() });
                            }
                        }
                    }
                } catch (err) {
                    console.warn('[GrokExtractor] Path-based extraction failed for page, falling back to heuristic:', err);
                }

                // Fallback to heuristic search if path-based yielded nothing
                if (pageMessages.length === 0) {
                    const heuristicResults = findMessagesHeuristically(pageData);
                    // The heuristic results are collected recursively, we should reverse them if they are in reverse chronological order
                    heuristicResults.reverse();
                    pageMessages = heuristicResults;
                }

                // Add unique messages to our main list
                for (const msg of pageMessages) {
                    let displayRole = 'User';
                    if (/^(grok|assistant|agent)$/i.test(msg.role)) {
                        displayRole = 'Grok';
                    } else if (/^(system)$/i.test(msg.role)) {
                        displayRole = 'System';
                    }

                    const key = `${displayRole.toLowerCase()}:${msg.text}`;
                    if (!seen.has(key)) {
                        seen.add(key);
                        messages.push({ role: displayRole, text: msg.text });
                    }
                }
            }

            return messages;
        }

        convertApiDataToHtml(apiDataArray) {
            console.log('[GrokExtractor] Converting API data to HTML');
            console.log('[GrokExtractor] API data pages:', apiDataArray.length);

            const messages = this.extractUniqueMessages(apiDataArray);
            console.log('[GrokExtractor] Extracted messages count:', messages.length);

            if (messages.length === 0) {
                return '';
            }

            // Convert turns to Markdown
            let allMarkdown = '';
            for (const msg of messages) {
                if (msg.role === 'Grok') {
                    allMarkdown += `### Grok\n\n${msg.text}\n\n---\n\n`;
                } else if (msg.role === 'User') {
                    allMarkdown += `### User\n\n${msg.text}\n\n---\n\n`;
                } else {
                    allMarkdown += `### ${msg.role}\n\n${msg.text}\n\n---\n\n`;
                }
            }

            if (allMarkdown.endsWith('\n\n---\n\n')) {
                allMarkdown = allMarkdown.substring(0, allMarkdown.length - 7);
            }

            this.allContent = allMarkdown;

            return this.convertMarkdownToHtml(allMarkdown);
        }

        getBloggerFormattedHtml(htmlContent) {
            return `<div class="grok-blogger-post" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333333; max-width: 800px; margin: 0 auto; padding: 20px 0;">
  <style>
    .grok-blogger-post h3 {
      color: #1da1f2;
      border-bottom: 1px solid #e1e8ed;
      padding-bottom: 6px;
      margin-top: 24px;
      margin-bottom: 12px;
      font-size: 1.3em;
    }
    .grok-blogger-post p {
      margin-top: 0;
      margin-bottom: 16px;
    }
    .grok-blogger-post pre {
      background: #f5f8fa;
      border: 1px solid #ccd6dd;
      border-radius: 8px;
      padding: 12px 16px;
      overflow-x: auto;
      font-family: Consolas, Monaco, monospace;
      font-size: 13px;
      line-height: 1.5;
      margin-bottom: 16px;
    }
    .grok-blogger-post code {
      background: #f5f8fa;
      padding: 2px 6px;
      border-radius: 4px;
      font-family: Consolas, Monaco, monospace;
      font-size: 12px;
    }
    .grok-blogger-post pre code {
      background: none;
      padding: 0;
      font-size: inherit;
    }
    .grok-blogger-post blockquote {
      border-left: 4px solid #1da1f2;
      margin: 0 0 16px 0;
      padding-left: 16px;
      color: #657786;
      font-style: italic;
    }
    .grok-blogger-post hr {
      border: none;
      border-top: 1px solid #e1e8ed;
      margin: 24px 0;
    }
    .grok-blogger-post table {
      border-collapse: collapse;
      width: 100%;
      margin-bottom: 16px;
      font-size: 13px;
    }
    .grok-blogger-post th, .grok-blogger-post td {
      border: 1px solid #ccd6dd;
      padding: 8px 12px;
      text-align: left;
    }
    .grok-blogger-post th {
      background-color: #f5f8fa;
      font-weight: 600;
    }
    .grok-blogger-post ul, .grok-blogger-post ol {
      margin-top: 0;
      margin-bottom: 16px;
      padding-left: 24px;
    }
    .grok-blogger-post li {
      margin-bottom: 6px;
    }
  </style>

${htmlContent}

</div>`;
        }

        // Formats HTML inside Blogger post container, copies to clipboard and triggers checkmark animation
        async copyToClipboard() {
            if (!this.currentHtml) return;

            try {
                // Format the HTML markup template for Blogger
                const bloggerHtml = this.getBloggerFormattedHtml(this.currentHtml);
                await navigator.clipboard.writeText(bloggerHtml);
                this.showToast('HTML copied to clipboard!');

                const copyBtn = document.getElementById('copyBtn');
                if (copyBtn) {
                    const originalHtml = copyBtn.innerHTML;
                    // Trigger copy animation checkmark style
                    copyBtn.classList.add('copied');
                    copyBtn.innerHTML = `
                        <svg xmlns="http://www.w3.org/2000/svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
                        <span>Copied</span>
                    `;
                    // Restore original HTML after 1.8 seconds timeout
                    setTimeout(() => {
                        copyBtn.classList.remove('copied');
                        copyBtn.innerHTML = originalHtml;
                    }, 1800);
                }
            } catch (error) {
                console.error('[GrokExtractor] Copy failed:', error);
                this.showToast('Copy failed, try again');
            }
        }

        downloadHtml() {
            if (!this.currentHtml) return;

            const bloggerHtml = this.getBloggerFormattedHtml(this.currentHtml);
            const fullHtml = `<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <title>Grok Conversation</title>
</head>
<body>
${bloggerHtml}
</body>
</html>`;

            const blob = new Blob([fullHtml], { type: 'text/html' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'grok-conversation.html';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            this.showToast('HTML file downloaded!');
        }

        showToast(message) {
            const toast = document.getElementById('toastNotification');
            if (toast) {
                toast.textContent = message;
                toast.classList.add('visible');
                
                if (this.toastTimeout) {
                    clearTimeout(this.toastTimeout);
                }
                
                this.toastTimeout = setTimeout(() => {
                    toast.classList.remove('visible');
                }, 2000);
            } else {
                console.log('[GrokExtractor Toast]:', message);
            }
        }

        delay(ms) {
            return new Promise(resolve => setTimeout(resolve, ms));
        }
    }

    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        console.log('[GrokExtractor] Received message:', request);
        if (request.action === 'initSidebar') {
            const extractor = new GrokExtractor();
            extractor.initializeSidebar().then(() => {
                sendResponse({ success: true });
            }).catch(error => {
                sendResponse({ success: false, error: error.message });
            });
            return true;
        } else if (request.action === 'openSidebar') {
            // Open sidebar by adding 'open' class
            const sidebar = document.getElementById('grokSidebar');
            if (sidebar) {
                sidebar.classList.add('open');
                if (window.grokExtractorInstance) {
                    window.grokExtractorInstance.updateUIFromData();
                }
                sendResponse({ success: true });
            } else {
                // Sidebar not found, try to initialize
                const extractor = new GrokExtractor();
                extractor.initializeSidebar().then(() => {
                    setTimeout(() => {
                        const sidebar = document.getElementById('grokSidebar');
                        if (sidebar) {
                            sidebar.classList.add('open');
                            extractor.updateUIFromData();
                        }
                        sendResponse({ success: true });
                    }, 300);
                }).catch(error => {
                    sendResponse({ success: false, error: error.message });
                });
                return true;
            }
        }
    });

    // Initialize sidebar when content script loads
    const extractor = new GrokExtractor();
    extractor.initializeSidebar();

    console.log('[GrokExtractor] Content script loaded and ready');
})();
