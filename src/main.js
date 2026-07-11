import { Actor, log } from 'apify';
import { PlaywrightCrawler } from 'crawlee';

await Actor.init();

const input = await Actor.getInput() || {};
const { startUrls = [], maxItems = 100, proxyConfig } = input;

const proxyConfiguration = await Actor.createProxyConfiguration(proxyConfig);

let itemCount = 0;

const crawler = new PlaywrightCrawler({
    proxyConfiguration,
    maxConcurrency: 5,
    requestHandlerTimeoutSecs: 60,
    requestHandler: async ({ request, page, log }) => {
        log.info(`Processing ${request.url}...`);

        try { await page.waitForSelector('article, .cldt-summary-full-item, .ListItem_wrapper__J_0_f, [data-testid="list-item"]', { timeout: 10000 }); } catch (e) {
            log.warning('Could not find car listings within timeout.');
        }

        const items = await page.$$eval('article, .cldt-summary-full-item, .ListItem_wrapper__J_0_f, [data-testid="list-item"]', (cards) => {
            return cards.map(card => {
                const titleEl = card.querySelector('h2');
                const subtitleEl = card.querySelector('.ListItem_subtitle__bIaqj, [class*="subtitle"], h3');
                const linkEl = card.querySelector('a');
                const priceEl = card.querySelector('.Price_price__WYU9P, [class*="price"]');
                const detailsEl = card.querySelectorAll('.VehicleDetailTable_item__koEV4, [class*="detail"]');
                
                let details = [];
                detailsEl.forEach(el => details.push(el.innerText.trim()));
                
                return {
                    url: linkEl ? linkEl.href : location.href,
                    title: titleEl ? titleEl.innerText.trim() : card.innerText.split('\n')[0].trim(),
                    subtitle: subtitleEl ? subtitleEl.innerText.trim() : null,
                    price: priceEl ? priceEl.innerText.trim() : null,
                    details: details
                };
            }).filter(c => c.title.length > 0);
        });

        const itemsToExtract = [];
        for (const item of items) {
            if (itemCount >= maxItems) break;
            itemsToExtract.push(item);
            itemCount++;
        }

        if (itemsToExtract.length > 0) {
            await Actor.pushData(itemsToExtract);
            log.info(`Pushed ${itemsToExtract.length} cars to dataset.`);
        } else {
            log.warning('No cars found on this page. Check selectors if expected.');
        }
    },
    failedRequestHandler: ({ request, log }) => {
        log.error(`Request ${request.url} failed too many times.`);
    },
});

const initialRequests = [];

if (startUrls && startUrls.length > 0) {
    for (const req of startUrls) {
        initialRequests.push(typeof req === 'string' ? req : req.url);
    }
} else {
    log.warning('No startUrls provided. Please provide an AutoScout24 URL.');
}

if (initialRequests.length > 0) {
    await crawler.run(initialRequests);
}

await Actor.exit();
