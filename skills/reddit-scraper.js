/**
 * Reddit Scraper Skill for Local Service Lead Harvester
 * 
 * Monitors subreddits for service-related posts
 * Uses PRAW (Python Reddit API Wrapper) for reliable access
 * 
 * Note: This is a Node.js wrapper that calls Python script
 * 
 * Usage: node skills/reddit-scraper.js <business_id> <subreddit> [keywords...]
 */

const { exec } = require('child_process');
const { promisify } = require('util');
const { createClient } = require('@supabase/supabase-js');
const path = require('path');
const fs = require('fs');

const execAsync = promisify(exec);

const supabase = createClient(
  process.env.SUPABASE_URL || 'https://suyjiwbqnciegxxojlmq.supabase.co',
  process.env.SUPABASE_SERVICE_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN1eWppd2JxbmNpZWd4eG9qbG1xIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MDk5MjY5MywiZXhwIjoyMDg2NTY4NjkzfQ.qjnoyeEU7CjUq5EU_MMWJ5uPnME3Lu9ClPY8Ipcp6XE'
);

const DEFAULT_KEYWORDS = [
  'plumber', 'plumbing', 'leak', 'water heater', 'clogged drain',
  'HVAC', 'air conditioning', 'AC repair', 'furnace', 'heating',
  'roofer', 'roof repair', 'roof leak', 'siding', 'gutter',
  'electrician', 'electrical', 'outlet', 'wiring', 'breaker',
  'landscaper', 'landscaping', 'lawn', 'tree removal', 'sprinkler',
  'handyman', 'repair', 'fix', 'emergency', 'ASAP', 'urgent',
  'recommendation', 'looking for', 'need a', 'anyone know', 'who can'
];

/**
 * Check if Python and PRAW are available
 */
async function checkPrerequisites() {
  try {
    await execAsync('python3 --version');
  } catch {
    throw new Error('Python 3 is not installed. Please install Python 3.7+');
  }

  try {
    await execAsync('python3 -c "import praw"');
  } catch {
    console.log('📦 Installing PRAW...');
    await execAsync('pip3 install praw');
  }
}

/**
 * Scrape subreddit using Python/PRAW
 */
async function scrapeReddit(subreddit, keywords, since = null) {
  await checkPrerequisites();

  // Create temporary Python script
  const pythonScript = `
import praw
import json
import sys
from datetime import datetime, timedelta

# Reddit API credentials (use environment variables in production)
reddit = praw.Reddit(
    client_id="${process.env.REDDIT_CLIENT_ID || 'YOUR_CLIENT_ID'}",
    client_secret="${process.env.REDDIT_CLIENT_SECRET || 'YOUR_CLIENT_SECRET'}",
    user_agent="LocalServiceHarvester/1.0 by YourUsername"
)

subreddit_name = sys.argv[1]
keywords = sys.argv[2].split(',')
since_timestamp = int(sys.argv[3]) if sys.argv[3] else None

try:
    subreddit = reddit.subreddit(subreddit_name)
    posts = []
    
    # Get recent submissions
    for submission in subreddit.new(limit=50):
        # Skip if too old
        if since_timestamp and submission.created_utc < since_timestamp:
            continue
            
        # Check keywords in title or selftext
        content = (submission.title + ' ' + (submission.selftext or '')).lower()
        found_keywords = [kw for kw in keywords if kw.lower() in content]
        
        if not found_keywords:
            continue
        
        posts.append({
            'id': submission.id,
            'title': submission.title,
            'content': submission.selftext or '',
            'url': f"https://reddit.com{submission.permalink}",
            'author': str(submission.author) if submission.author else '[deleted]',
            'created_utc': submission.created_utc,
            'score': submission.score,
            'num_comments': submission.num_comments,
            'keywords': found_keywords
        })
    
    print(json.dumps(posts))
    
except Exception as e:
    print(json.dumps({'error': str(e)}), file=sys.stderr)
    sys.exit(1)
`;

  const scriptPath = path.join(__dirname, '_reddit_temp.py');
  fs.writeFileSync(scriptPath, pythonScript);

  try {
    const sinceTimestamp = since ? Math.floor(since.getTime() / 1000) : '';
    const { stdout, stderr } = await execAsync(
      `python3 "${scriptPath}" "${subreddit}" "${keywords.join(',')}" "${sinceTimestamp}"`,
      { timeout: 60000 }
    );

    if (stderr) {
      console.error('Python stderr:', stderr);
    }

    const posts = JSON.parse(stdout);
    return posts.map(post => ({
      externalPostId: post.id,
      externalUrl: post.url,
      platform: 'reddit',
      authorName: post.author,
      authorProfileUrl: `https://reddit.com/user/${post.author}`,
      postContent: `${post.title}\n\n${post.content}`,
      postedAt: new Date(post.created_utc * 1000).toISOString(),
      extractedKeywords: post.keywords,
      score: post.score,
      numComments: post.num_comments
    }));

  } finally {
    // Cleanup temp file
    fs.unlinkSync(scriptPath);
  }
}

/**
 * Alternative: Pure Node.js implementation using Reddit JSON API
 * No authentication required, but limited to public subreddits
 */
async function scrapeRedditNode(subreddit, keywords, since = null) {
  const fetch = (await import('node-fetch')).default;
  const posts = [];

  try {
    // Reddit JSON API (no auth required for public subs)
    const url = `https://www.reddit.com/r/${subreddit}/new.json?limit=50`;
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'LocalServiceHarvester/1.0'
      }
    });

    if (!response.ok) {
      throw new Error(`Reddit API error: ${response.status}`);
    }

    const data = await response.json();

    for (const child of data.data.children) {
      const post = child.data;

      // Skip if too old
      if (since && new Date(post.created_utc * 1000) < since) {
        continue;
      }

      // Check keywords
      const content = `${post.title} ${post.selftext || ''}`.toLowerCase();
      const foundKeywords = keywords.filter(kw =>
        content.includes(kw.toLowerCase())
      );

      if (foundKeywords.length === 0) continue;

      posts.push({
        externalPostId: post.id,
        externalUrl: `https://reddit.com${post.permalink}`,
        platform: 'reddit',
        authorName: post.author,
        authorProfileUrl: `https://reddit.com/user/${post.author}`,
        postContent: `${post.title}\n\n${post.selftext || ''}`,
        postedAt: new Date(post.created_utc * 1000).toISOString(),
        extractedKeywords: foundKeywords,
        score: post.score,
        numComments: post.num_comments
      });
    }

  } catch (error) {
    console.error('Reddit API error:', error.message);
    throw error;
  }

  return posts;
}

/**
 * Save posts to database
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
    platform: 'reddit',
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
  const subreddit = process.argv[3]; // Just the name, e.g., "houston"
  const keywords = process.argv.slice(4).length > 0
    ? process.argv.slice(4)
    : DEFAULT_KEYWORDS;

  if (!businessId || !subreddit) {
    console.error('Usage: node reddit-scraper.js <business_id> <subreddit> [keywords...]');
    console.error('Example: node reddit-scraper.js uuid houston plumber leak');
    process.exit(1);
  }

  // Clean subreddit name
  const cleanSubreddit = subreddit.replace(/^r\//, '').replace(/^https:\/\/.*reddit.com\/r\//, '').split('/')[0];

  console.log('='.repeat(60));
  console.log('🤖 Reddit Scraper - Local Service Lead Harvester');
  console.log('='.repeat(60));
  console.log(`Business ID: ${businessId}`);
  console.log(`Subreddit: r/${cleanSubreddit}`);
  console.log(`Keywords: ${keywords.join(', ')}`);
  console.log('='.repeat(60));

  const groupUrl = `https://reddit.com/r/${cleanSubreddit}`;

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
    // Try Python/PRAW first, fallback to Node.js
    let posts;
    try {
      console.log('🔧 Trying Python/PRAW...');
      posts = await scrapeReddit(cleanSubreddit, keywords, since);
    } catch (pyError) {
      console.log('⚠️  PRAW failed, using Node.js fallback...');
      posts = await scrapeRedditNode(cleanSubreddit, keywords, since);
    }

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

module.exports = { scrapeReddit, scrapeRedditNode, savePosts, detectUrgency };
