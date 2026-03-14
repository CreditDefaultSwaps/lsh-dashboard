/**
 * Nextdoor Scraper Skill for Local Service Lead Harvester
 * 
 * Monitors Nextdoor neighborhood feeds for service-related posts
 * Uses Playwright for browser automation
 * 
 * Usage: node skills/nextdoor-scraper.js <business_id> <neighborhood_url> [keywords...]
 */

const { chromium } = require('playwright');
const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

// Service-related keywords to look for
const DEFAULT_KEYWORDS = [
  'plumber', 'plumbing', 'leak', 'water heater', 'clogged drain',
  'HVAC', 'air conditioning', 'AC repair', 'furnace', 'heating',
  'roofer', 'roof repair', 'roof leak', 'siding', 'gutter',
  'electrician', 'electrical', 'outlet', 'wiring', 'breaker',
  'landscaper', 'landscaping', 'lawn', 'tree removal', 'sprinkler',
  'handyman', 'repair', 'fix', 'emergency', 'ASAP', 'urgent'
];

/**
 * Extract posts from Nextdoor feed
 * @param {string} neighborhoodUrl - Nextdoor neighborhood URL
 * @param {string[]} keywords - Keywords to filter for
 * @param {Date} since - Only get posts after this date
 * @returns {Promise<Array>} Array of post objects
 */
async function scrapeNextdoor(neighborhoodUrl, keywords, since = null) {
  const browser = await chromium.launch({ 
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  });
  
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });
  
  const page = await context.newPage();
  const posts = [];
  
  try {
    console.log(`🔍 Navigating to: ${neighborhoodUrl}`);
    await page.goto(neighborhoodUrl, { waitUntil: 'networkidle', timeout: 30000 });
    
    // Wait for feed to load
    await page.waitForSelector('[data-testid="feed-post"], .post-content, .feed-item', { timeout: 10000 });
    
    // Scroll to load more posts (simulate user behavior)
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.scrollBy(0, 800));
      await page.waitForTimeout(1500);
    }
    
    // Extract posts using multiple selectors (Nextdoor changes these often)
    const postElements = await page.$$([
      '[data-testid="feed-post"]',
      '.post-content',
      '.feed-item',
      '[class*="post"]',
      'article'
    ].join(', '));
    
    console.log(`📄 Found ${postElements.length} potential posts`);
    
    for (const element of postElements.slice(0, 20)) { // Limit to 20 posts
      try {
        const post = await extractPostData(element, keywords);
        if (post && (!since || new Date(post.postedAt) > since)) {
          posts.push(post);
        }
      } catch (err) {
        // Skip malformed posts
        continue;
      }
    }
    
  } catch (error) {
    console.error('❌ Scraping error:', error.message);
    throw error;
  } finally {
    await browser.close();
  }
  
  return posts;
}

/**
 * Extract data from a single post element
 */
async function extractPostData(element, keywords) {
  // Try multiple selectors for content
  const contentSelectors = [
    '[data-testid="post-body"]',
    '.post-body',
    '.content-text',
    'p[class*="content"]',
    'p'
  ];
  
  let content = '';
  for (const selector of contentSelectors) {
    const el = await element.$(selector);
    if (el) {
      content = await el.textContent() || '';
      if (content.trim()) break;
    }
  }
  
  // Skip if no content
  if (!content.trim()) return null;
  
  // Check if post contains any keywords (case insensitive)
  const contentLower = content.toLowerCase();
  const foundKeywords = keywords.filter(kw => 
    contentLower.includes(kw.toLowerCase())
  );
  
  // Skip if no keywords match
  if (foundKeywords.length === 0) return null;
  
  // Extract author
  const authorSelectors = [
    '[data-testid="author-name"]',
    '.author-name',
    '[class*="author"]',
    '[class*="user"]'
  ];
  
  let author = 'Unknown';
  for (const selector of authorSelectors) {
    const el = await element.$(selector);
    if (el) {
      author = await el.textContent() || 'Unknown';
      if (author !== 'Unknown') break;
    }
  }
  
  // Extract timestamp
  const timeSelectors = [
    'time',
    '[data-testid="timestamp"]',
    '.timestamp',
    '[class*="time"]'
  ];
  
  let postedAt = new Date().toISOString();
  for (const selector of timeSelectors) {
    const el = await element.$(selector);
    if (el) {
      const datetime = await el.getAttribute('datetime');
      const text = await el.textContent();
      if (datetime) {
        postedAt = new Date(datetime).toISOString();
        break;
      }
    }
  }
  
  // Extract post URL
  let postUrl = '';
  const linkSelectors = [
    'a[href*="/post/"]',
    'a[href*="/news_feed/"]'
  ];
  
  for (const selector of linkSelectors) {
    const el = await element.$(selector);
    if (el) {
      const href = await el.getAttribute('href');
      if (href) {
        postUrl = href.startsWith('http') ? href : `https://nextdoor.com${href}`;
        break;
      }
    }
  }
  
  // Generate unique post ID
  const postId = postUrl ? postUrl.split('/').pop() : `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  
  return {
    externalPostId: postId,
    externalUrl: postUrl,
    platform: 'nextdoor',
    authorName: author.trim(),
    authorProfileUrl: '', // Nextdoor doesn't expose this easily
    postContent: content.trim(),
    postedAt,
    extractedKeywords: foundKeywords,
    rawHtml: null // Don't store raw HTML to save space
  };
}

/**
 * Save posts to database
 */
async function savePosts(businessId, sourceId, posts) {
  let saved = 0;
  let duplicates = 0;
  
  for (const post of posts) {
    // Check for duplicate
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
    
    // Insert new lead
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

/**
 * Detect urgency signals in post content
 */
function detectUrgency(content) {
  const urgencyWords = ['asap', 'urgent', 'emergency', 'today', 'now', 'immediately', 'burst', 'flooding', 'broken'];
  const contentLower = content.toLowerCase();
  return urgencyWords.filter(word => contentLower.includes(word));
}

/**
 * Update scraping log
 */
async function logScrape(sourceId, businessId, postsChecked, postsNew, postsQualified, errorMessage = null) {
  await supabase.from('scraping_logs').insert({
    source_id: sourceId,
    business_id: businessId,
    platform: 'nextdoor',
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
  const neighborhoodUrl = process.argv[3];
  const keywords = process.argv.slice(4).length > 0 
    ? process.argv.slice(4) 
    : DEFAULT_KEYWORDS;
  
  if (!businessId || !neighborhoodUrl) {
    console.error('Usage: node nextdoor-scraper.js <business_id> <neighborhood_url> [keywords...]');
    console.error('Example: node nextdoor-scraper.js uuid "https://nextdoor.com/feed/" plumber leak');
    process.exit(1);
  }
  
  console.log('='.repeat(60));
  console.log('🔍 Nextdoor Scraper - Local Service Lead Harvester');
  console.log('='.repeat(60));
  console.log(`Business ID: ${businessId}`);
  console.log(`URL: ${neighborhoodUrl}`);
  console.log(`Keywords: ${keywords.join(', ')}`);
  console.log('='.repeat(60));
  
  // Get source info from database
  const { data: source } = await supabase
    .from('monitored_sources')
    .select('*')
    .eq('business_id', businessId)
    .eq('source_url', neighborhoodUrl)
    .single();
  
  const sourceId = source?.id || null;
  
  // Get last scrape time to avoid duplicates
  const { data: lastLog } = await supabase
    .from('scraping_logs')
    .select('completed_at')
    .eq('source_id', sourceId)
    .order('completed_at', { ascending: false })
    .limit(1)
    .single();
  
  const since = lastLog ? new Date(lastLog.completed_at) : new Date(Date.now() - 24 * 60 * 60 * 1000); // Default: last 24h
  
  try {
    // Scrape posts
    const posts = await scrapeNextdoor(neighborhoodUrl, keywords, since);
    console.log(`\n✅ Found ${posts.length} matching posts`);
    
    // Save to database
    const { saved, duplicates } = await savePosts(businessId, sourceId, posts);
    console.log(`💾 Saved: ${saved} new leads`);
    console.log(`🔄 Duplicates: ${duplicates}`);
    
    // Log scrape
    await logScrape(sourceId, businessId, posts.length + duplicates, saved, posts.length);
    
    // Update source last_scraped_at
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

// Run if called directly
if (require.main === module) {
  main();
}

module.exports = { scrapeNextdoor, savePosts, detectUrgency };
