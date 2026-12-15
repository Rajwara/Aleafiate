<?php
/**
 * Plugin Name: Aleafiate site connector
 * Description: Rebuilds the Aleafiate website when blog posts are published, updated or removed, and keeps this WordPress site out of search results (posts are shown on the main website).
 * Version: 1.0.0
 * Author: Aleafiate
 */

if (!defined('ABSPATH')) exit;

const ALEAFIATE_OPT = 'aleafiate_site_connector';

function aleafiate_opts() {
  return wp_parse_args(get_option(ALEAFIATE_OPT, []), ['hook' => '', 'site' => '', 'redirect' => 0]);
}

/* ---------- Rebuild the website when posts change ---------- */

function aleafiate_trigger_rebuild($why = '') {
  $o = aleafiate_opts();
  if (!$o['hook']) return false;
  // Several saves in quick succession only start one rebuild.
  if (get_transient('aleafiate_rebuild_lock')) return true;
  set_transient('aleafiate_rebuild_lock', 1, 20);
  $r = wp_remote_post($o['hook'], ['timeout' => 10, 'blocking' => true]);
  $ok = !is_wp_error($r) && wp_remote_retrieve_response_code($r) < 300;
  update_option('aleafiate_last_rebuild', ['time' => current_time('mysql'), 'ok' => $ok, 'why' => $why,
    'msg' => is_wp_error($r) ? $r->get_error_message() : wp_remote_retrieve_response_code($r)], false);
  return $ok;
}

// Publish, unpublish, edit a published post, or trash it.
add_action('transition_post_status', function ($new, $old, $post) {
  if ($post->post_type !== 'post' || wp_is_post_revision($post) || wp_is_post_autosave($post)) return;
  if ($new === 'publish' || $old === 'publish') aleafiate_trigger_rebuild("\"{$post->post_title}\" $old → $new");
}, 10, 3);

// Topic renamed or deleted (changes the blog filter).
foreach (['edited_category', 'delete_category'] as $h) add_action($h, fn() => aleafiate_trigger_rebuild('topics changed'));

/* ---------- Keep this WordPress site out of Google ---------- */

add_filter('wp_robots', fn($r) => ['noindex' => true, 'nofollow' => true]);
add_filter('pre_option_blog_public', fn() => '0');

// Optional: send visitors of the WordPress front end to the main website.
add_action('template_redirect', function () {
  $o = aleafiate_opts();
  if (!$o['redirect'] || !$o['site'] || is_user_logged_in() || is_preview()) return;
  $site = untrailingslashit($o['site']);
  $to = is_singular('post') ? "$site/blog-" . get_post_field('post_name', get_queried_object_id()) : "$site/blog";
  wp_redirect($to, 301);
  exit;
});

/* ---------- Settings → Aleafiate website ---------- */

add_action('admin_menu', function () {
  add_options_page('Aleafiate website', 'Aleafiate website', 'manage_options', 'aleafiate-site', 'aleafiate_settings_page');
});

add_action('admin_init', function () {
  register_setting('aleafiate_site', ALEAFIATE_OPT, ['sanitize_callback' => function ($v) {
    return ['hook' => esc_url_raw(trim($v['hook'] ?? '')), 'site' => esc_url_raw(trim($v['site'] ?? '')), 'redirect' => empty($v['redirect']) ? 0 : 1];
  }]);
  if (isset($_POST['aleafiate_rebuild_now']) && check_admin_referer('aleafiate_rebuild_now') && current_user_can('manage_options')) {
    delete_transient('aleafiate_rebuild_lock');
    $ok = aleafiate_trigger_rebuild('manual rebuild');
    wp_safe_redirect(add_query_arg('rebuilt', $ok ? '1' : '0', admin_url('options-general.php?page=aleafiate-site')));
    exit;
  }
});

function aleafiate_settings_page() {
  $o = aleafiate_opts();
  $last = get_option('aleafiate_last_rebuild');
  ?>
  <div class="wrap">
    <h1>Aleafiate website</h1>
    <p>Blog posts published here appear on the main website about a minute after you publish, update or delete them.</p>
    <?php if (isset($_GET['rebuilt'])): ?>
      <div class="notice notice-<?php echo $_GET['rebuilt'] === '1' ? 'success' : 'error'; ?>"><p><?php echo $_GET['rebuilt'] === '1' ? 'Website rebuild started. Changes will be live in about a minute.' : 'The rebuild could not be started. Check the deploy hook URL.'; ?></p></div>
    <?php endif; ?>
    <form method="post" action="options.php">
      <?php settings_fields('aleafiate_site'); ?>
      <table class="form-table">
        <tr><th><label for="al-hook">Vercel deploy hook URL</label></th>
          <td><input id="al-hook" class="regular-text code" type="url" name="<?php echo ALEAFIATE_OPT; ?>[hook]" value="<?php echo esc_attr($o['hook']); ?>">
          <p class="description">From Vercel: Project → Settings → Git → Deploy Hooks.</p></td></tr>
        <tr><th><label for="al-site">Main website address</label></th>
          <td><input id="al-site" class="regular-text code" type="url" name="<?php echo ALEAFIATE_OPT; ?>[site]" value="<?php echo esc_attr($o['site']); ?>" placeholder="https://www.aleafiate.com.au"></td></tr>
        <tr><th>Visitors</th>
          <td><label><input type="checkbox" name="<?php echo ALEAFIATE_OPT; ?>[redirect]" value="1" <?php checked($o['redirect']); ?>> Send visitors of this WordPress site to the main website</label>
          <p class="description">You stay logged in and can still preview drafts here.</p></td></tr>
      </table>
      <?php submit_button(); ?>
    </form>
    <hr>
    <form method="post">
      <?php wp_nonce_field('aleafiate_rebuild_now'); ?>
      <p><button class="button" name="aleafiate_rebuild_now" value="1">Rebuild website now</button></p>
    </form>
    <?php if ($last): ?>
      <p class="description">Last rebuild: <?php echo esc_html($last['time']); ?> (<?php echo esc_html($last['why']); ?>): <?php echo $last['ok'] ? 'started' : 'failed: ' . esc_html($last['msg']); ?></p>
    <?php endif; ?>
  </div>
  <?php
}
