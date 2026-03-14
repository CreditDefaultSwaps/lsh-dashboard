/**
 * Facebook Group Scraper Skill for Local Service Lead Harvester
 * 
 * Monitors Facebook groups for service-related posts
 * Uses Playwright with stealth mode for bot detection evasion
 * 
 * Usage: node skills/facebook-scraper.js <business_id> <group_url> [keywords...]
 */

const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

// Service-related keywords
const DEFAULT_KEYWORDS = [
  'plumber', 'plumbing', 'leak', 'water heater', 'clogged drain', 'pipe burst',
  'HVAC', 'air conditioning', 'AC repair', 'furnace', 'heating', 'cooling',
  'roofer', 'roof repair', 'roof leak', 'siding', 'gutter', 'shingles',
  'electrician', 'electrical', 'outlet', 'wiring', 'breaker', 'panel',
  'landscaper', 'landscaping', 'lawn', 'tree removal', 'sprinkler', 'mowing',
  'handyman', 'repair', 'fix', 'emergency', 'ASAP', 'urgent', 'recommendation',
  'looking for', 'need a', 'anyone know', 'suggestions for'
];

/**
 * Scrape posts from Facebook group
 * @param {string} groupUrl - Facebook group URL
 * @param {string[]} keywords - Keywords to filter for
 * @param {Date} since - Only get posts after this date
 * @param {string} cookies - Optional: Facebook session cookies
 * @returns {Promise<Array>} Array of post objects
 */
async function scrapeFacebookGroup(groupUrl, keywords, since = null, cookies = null) {
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-accelerated-2d-canvas',
      '--disable-gpu',
      '--window-size=1920,1080'
    ]
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1920, height: 1080 },
    locale: 'en-US',
    timezoneId: 'America/Chicago'
  });

  // Add cookies if provided (for authenticated access)
  if (cookies) {
    await context.addCookies(cookies);
  }

  const page = await context.newPage();
  const posts = [];

  try {
    console.log(`🔍 Navigating to: ${groupUrl}`);
    
    // Add extra headers to avoid detection
    await page.setExtraHTTPHeaders({
      'Accept-Language': 'en-US,en;q=0.9',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
    });

    await page.goto(groupUrl, { 
      waitUntil: 'networkidle',
      timeout: 45000 
    });

    // Handle login wall if present (public groups may show limited content)
    const loginWall = await page.$('text=Log In');
    if (loginWall) {
      console.log('⚠️  Login wall detected. Public posts only.');
    }

    // Wait for feed to load with multiple selectors
    await page.waitForSelector([
      '[role="feed"]',
      '[data-pagelet="GroupFeed"]',
      'div[role="article"]',
      '.x1yztbdb' // Facebook's dynamic class pattern
    ].join(', '), { timeout: 15000 });

    // Scroll to load more posts
    console.log('📜 Scrolling to load posts...');
    for (let i = 0; i < 5; i++) {
      await page.evaluate(() => {
        window.scrollBy(0, 1000);
      });
      await page.waitForTimeout(2000 + Math.random() * 1000); // Random delay
    }

    // Extract posts using Facebook's structure
    const postElements = await page.$$([
      'div[role="article"]',
      '[data-pagelet="GroupFeed"] > div > div',
      '.x1yztbdb.x1n2onr6' // Post container pattern
    ].join(', '));

    console.log(`📄 Found ${postElements.length} potential posts`);

    for (const element of postElements.slice(0, 25)) {
      try {
        const post = await extractFacebookPost(element, keywords);
        if (post && (!since || new Date(post.postedAt) > since)) {
          posts.push(post);
        }
      } catch (err) {
        continue;
      }
    }

  } catch (error) {
    console.error('❌ Scraping error:', error.message);
    
    // Take screenshot for debugging
    if (process.env.DEBUG) {
      await page.screenshot({ path: 'facebook-error.png', fullPage: true });
      console.log('📸 Error screenshot saved: facebook-error.png');
    }
    
    throw error;
  } finally {
    await browser.close();
  }

  return posts;
}

/**
 * Extract data from a Facebook post element
 */
async function extractFacebookPost(element, keywords) {
  // Content selectors (Facebook uses dynamic classes, so we use attribute selectors)
  const contentSelectors = [
    'div[data-ad-preview="message"]',
    'span[class*="x193iq5w"]',
    'div[dir="auto"]',
    '.xdj266r' // Text content class pattern
  ];

  let content = '';
  for (const selector of contentSelectors) {
    const el = await element.$(selector);
    if (el) {
      content = await el.textContent() || '';
      if (content.trim().length > 10) break; // Ensure substantial content
    }
  }

  if (!content.trim() || content.length < 20) return null;

  // Check keywords
  const contentLower = content.toLowerCase();
  const foundKeywords = keywords.filter(kw =>
    contentLower.includes(kw.toLowerCase())
  );

  if (foundKeywords.length === 0) return null;

  // Extract author
  const authorSelectors = [
    'a[role="link"] strong span',
    'h3 a span',
    'a[class*="x1heor9g"]',
    '.xt0psk2' // Author class pattern
  ];

  let author = 'Unknown';
  for (const selector of authorSelectors) {
    const el = await element.$(selector);
    if (el) {
      const text = await el.textContent();
      if (text && text.length < 50) { // Sanity check for name length
        author = text;
        break;
      }
    }
  }

  // Extract timestamp
  let postedAt = new Date().toISOString();
  const timeSelectors = [
    'a[role="link"] span[dir="auto"]',
    'abbr',
    'span[class*="x4k7w5x"]'
  ];

  for (const selector of timeSelectors) {
    const el = await element.$(selector);
    if (el) {
      const datetime = await el.getAttribute('title');
      const text = await el.textContent();
      
      // Parse relative time (Facebook shows "2 hrs", "Yesterday", etc.)
      if (text) {
        postedAt = parseFacebookTime(text);
        break;
      }
    }
  }

  // Extract post URL
  let postUrl = '';
  const linkSelectors = [
    'a[href*="/groups/"][href*="/posts/"]',
    'a[role="link"][href*="/posts/"]'
  ];

  for (const selector of linkSelectors) {
    const el = await element.$(selector);
    if (el) {
      const href = await el.getAttribute('href');
      if (href) {
        postUrl = href.startsWith('http') ? href : `https://facebook.com${href}`;
        break;
      }
    }
  }

  // Generate post ID from URL or content hash
  const postId = postUrl 
    ? postUrl.split('/').pop()?.split('?')[0]
    : `${Date.now()}-${Buffer.from(content.substring(0, 50)).toString('base64').substring(0, 10)}`;

  return {
    externalPostId: postId,
    externalUrl: postUrl,
    platform: 'facebook',
    authorName: author.trim(),
    authorProfileUrl: '',
    postContent: content.trim(),
    postedAt,
    extractedKeywords: foundKeywords,
    rawHtml: null
  };
}

/**
 * Parse Facebook's relative time strings
 */
function parseFacebookTime(timeText) {
  const now = new Date();
  const lower = timeText.toLowerCase();

  if (lower.includes('min')) {
    const mins = parseInt(lower.match(/(\d+)\s*min/)?.[1] || '0');
    return new Date(now.getTime() - mins * 60000).toISOString();
  }
  if (lower.includes('hr') || lower.includes('hour')) {
    const hrs = parseInt(lower.match(/(\d+)\s*hr/)?.[1] || lower.match(/(\d+)\s*hour/)?.[1] || '0');
    return new Date(now.getTime() - hrs * 3600000).toISOString();
  }
  if (lower.includes('yesterday')) {
    return new Date(now.getTime() - 24 * 3600000).toISOString();
  }
  if (lower.includes('day')) {
    const days = parseInt(lower.match(/(\d+)\s*day/)?.[1] || '0');
    return new Date(now.getTime() - days * 24 * 3600000).toISOString();
  }

  return now.toISOString();
}

/**
 * Save posts to database (same as Nextdoor scraper)
 */
async function savePosts(businessId, sourceId, posts) {
  let saved = 0;
  let duplicates = 0;

  for (const post of posts) {
    const { data: existing } = await supabase
      .from('leads')
      .select('id')
      .eq('external_post_id', post.externalPostId)
      .eq('business_id', businessId)
      .single();

    if (existing) {
      duplicates++;
      continue;
    }

    const { error } = await supabase.from('leads').insert({
      business_id: businessId,
      source_id: sourceId,
      external_post_id: post.externalPostId,
      external_url: post.externalUrl,
      platform: post.platform,
      author_name: post.authorName,
      author_profile_url: post.authorProfileUrl,
      post_content: post.postContent,
      extracted_services: post.extractedKeywords,
      urgency_signals: detectUrgency(post.postContent),
      status: 'new'
    });

    if (error) {
      console.error(`❌ Failed to save post ${post.externalPostId}:`, error.message);
    } else {
      saved++;
    }
  }

  return { saved, duplicates };
}

function detectUrgency(content) {
  const urgencyWords = ['asap', 'urgent', 'emergency', 'today', 'now', 'immediately', 'burst', 'flooding', 'broken', 'help'];
  const contentLower = content.toLowerCase();
  return urgencyWords.filter(word => contentLower.includes(word));
}

async function logScrape(sourceId, businessId, postsChecked, postsNew, postsQualified, errorMessage = null) {
  await supabase.from('scraping_logs').insert({
    source_id: sourceId,
    business_id: businessId,
    platform: 'facebook',
    posts_checked: postsChecked,
    posts_new: postsNew,
    posts_qualified: postsQualified,
    error_message: errorMessage,
    completed_at: new Date().toISOString()
  });
}

/**
 * Main execution
 */
async function main() {
  const businessId = process.argv[2];
  const groupUrl = process.argv[3];
  const keywords = process.argv.slice(4).length > 0
    ? process.argv.slice(4)
    : DEFAULT_KEYWORDS;

  if (!businessId || !groupUrl) {
    console.error('Usage: node facebook-scraper.js <business_id> <group_url> [keywords...]');
    console.error('Example: node facebook-scraper.js uuid "https://facebook.com/groups/houstonhomeowners" plumber leak');
    process.exit(1);
  }

  console.log('='.repeat(60));
  console.log('📘 Facebook Group Scraper - Local Service Lead Harvester');
  console.log('='.repeat(60));
  console.log(`Business ID: ${businessId}`);
  console.log(`Group URL: ${groupUrl}`);
  console.log(`Keywords: ${keywords.join(', ')}`);
  console.log('='.repeat(60));

  const { data: source } = await supabase
    .from('monitored_sources')
    .select('*')
    .eq('business_id', businessId)
    .eq('source_url', groupUrl)
    .single();

  const sourceId = source?.id || null;

  const { data: lastLog } = await supabase
    .from('scraping_logs')
    .select('completed_at')
    .eq('source_id', sourceId)
    .order('completed_at', { ascending: false })
    .limit(1)
    .single();

  const since = lastLog ? new Date(lastLog.completed_at) : new Date(Date.now() - 24 * 60 * 60 * 1000);

  try {
    const posts = await scrapeFacebookGroup(groupUrl, keywords, since);
    console.log(`\n✅ Found ${posts.length} matching posts`);

    const { saved, duplicates } = await savePosts(businessId, sourceId, posts);
    console.log(`💾 Saved: ${saved} new leads`);
    console.log(`🔄 Duplicates: ${duplicates}`);

    await logScrape(sourceId, businessId, posts.length + duplicates, saved, posts.length);

    if (sourceId) {
      await supabase
        .from('monitored_sources')
        .update({ last_scraped_at: new Date().toISOString() })
        .eq('id', sourceId);
    }

    console.log('\n✨ Scrape complete!');

  } catch (error) {
    console.error('\n❌ Scrape failed:', error.message);
    await logScrape(sourceId, businessId, 0, 0, 0, error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = { scrapeFacebookGroup, savePosts, detectUrgency, parseFacebookTime };
