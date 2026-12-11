/* Public profiles and creator discovery. Uses only the user's Supabase session and RPCs. */
(() => {
  const bridge = () => window.WISH_PUBLIC_BRIDGE;
  const state = {
    uid: null, epoch: -1, profile: null, searchSeq: 0, feedSeq: 0, ownSeq: 0,
    followed: new Set(), pending: new Set(), blocked: new Set(), posts: [], ownPosts: [], stock: new Map(),
  };
  const uuid = value => bridge()?.isUuid(value) === true;
  const text = value => String(value || '');
  const escaped = value => bridge()?.escape(text(value)) || text(value);
  const client = () => bridge()?.client;
  const current = uid => !!uid && uid === bridge()?.uid && state.uid === uid && state.epoch === bridge()?.epoch;
  const sameSession = (uid, epoch) => uid === bridge()?.uid && epoch === bridge()?.epoch;
  const status = (id, value, error = false) => {
    const el = document.getElementById(id);
    if (el) { el.textContent = value; el.classList.toggle('error', error); }
  };
  async function rpc(name, args) {
    const b = bridge();
    if (!b?.uid || !client()) throw new Error('سجّل الدخول أولًا.');
    const response = await client().rpc(name, { ...args, p_expected_user_id: b.uid });
    if (response.error) throw response.error;
    return response.data;
  }
  function install() {
    const header = document.querySelector('header .tabs');
    if (header && !document.getElementById('wishProfileTab')) {
      header.insertAdjacentHTML('beforeend', '<button id="wishProfileTab" type="button" onclick="WishPublicFeatures.openProfile()">حسابي</button>');
    }
    const account = document.getElementById('profile')?.querySelector('.content');
    if (account && !document.getElementById('wishPublicProfileCard')) {
      account.insertAdjacentHTML('beforeend', `
        <div class="card" id="wishPublicProfileCard">
          <h2>الملف العام</h2><p class="hintline">الاسم والصورة والنبذة تظهر للزوار في صفحتك العامة ونتائج البحث.</p>
          <form id="wishPublicProfileForm">
            <div id="wishPublicAvatarPreview" aria-live="polite"></div>
            <label for="wishPublicName">اسم العرض</label><input id="wishPublicName" maxlength="35" autocomplete="nickname">
            <label for="wishPublicBio">نبذة قصيرة</label><textarea id="wishPublicBio" maxlength="280" rows="3"></textarea>
            <label for="wishPublicAvatar">صورة الحساب</label><input id="wishPublicAvatar" type="file" accept="image/jpeg">
            <button class="btn" type="submit">حفظ الملف العام</button><p id="wishPublicProfileStatus" role="status" aria-live="polite"></p>
          </form>
        </div>
        <div class="card wish-public-feature-card"><h2>اكتشف الحسابات</h2><label for="wishPublicSearch">ابحث بالاسم</label><input id="wishPublicSearch" maxlength="60"><button class="btn" id="wishPublicSearchButton" type="button">بحث</button><p id="wishPublicSearchStatus" role="status"></p><div id="wishPublicSearchResults"></div>
          <h3>مقاطع أتابعهم</h3><button class="btn secondary" id="wishFollowingRefresh" type="button">تحديث</button><p id="wishFollowingStatus" role="status"></p><div id="wishFollowingPosts"></div>
          <h3>مقاطعي المنشورة</h3><button class="btn secondary" id="wishOwnVideosRefresh" type="button">عرض مقاطعي</button><p id="wishOwnVideosStatus" role="status"></p><div id="wishOwnVideos"></div>
          <h3>متابعيني</h3><div id="wishFollowers"></div><h3>متابعاتي</h3><div id="wishFollowing"></div>
        </div>`);
      document.getElementById('wishPublicProfileForm').addEventListener('submit', saveProfile);
      document.getElementById('wishPublicSearchButton').onclick = () => searchAccounts();
      document.getElementById('wishPublicSearch').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); searchAccounts(); } });
      document.getElementById('wishFollowingRefresh').onclick = () => loadFollowingFeed();
      document.getElementById('wishOwnVideosRefresh').onclick = () => loadOwnVideos();
      const sellerList = document.getElementById('sellerProducts');
      if (sellerList) new MutationObserver(() => addStockEditors()).observe(sellerList, { childList: true, subtree: true });
    }
    if (!document.getElementById('wishPublicFeatureSections')) {
      const holder = document.createElement('div');
      holder.id = 'wishPublicFeatureSections';
      holder.innerHTML = `
        <section id="wish-public-author"><div class="content"><button class="btn secondary" onclick="WishPublicFeatures.back()">رجوع</button><h1 id="wishAuthorName"></h1><p id="wishAuthorBio"></p><button id="wishFollowToggle" class="btn" type="button"></button><div id="wishAuthorVideos"></div></div></section>
        <section id="wish-shared-video"><div class="content"><h1>مقطع مشترك</h1><p id="wishSharedStatus" role="status"></p><div id="wishSharedContent"></div></div></section>`;
      document.getElementById('profile').after(holder);
    }
    const posts = document.getElementById('posts');
    if (posts && !posts.dataset.wishShareBound) {
      posts.dataset.wishShareBound = '1';
      const observer = new MutationObserver(addShareButtons);
      observer.observe(posts, { childList: true, subtree: true });
      addShareButtons();
    }
  }
  function authChanged(session) {
    const uid = session?.user?.id || null;
    if (uid === state.uid && state.epoch === bridge()?.epoch) {
      // renderWishAuth resets the visible label from Auth metadata on token refresh.
      // Reapply the confirmed profile name instead of reverting to the login name.
      const name = document.getElementById('authDisplayName');
      if (name && state.profile?.display_name) name.textContent = state.profile.display_name;
      return;
    }
    state.uid = uid; state.epoch = bridge()?.epoch ?? -1;
    state.profile = null; state.followed.clear(); state.pending.clear(); state.blocked.clear();
    state.posts = []; state.ownPosts = []; state.stock.clear();
    bridge()?.externalPosts?.clear();
    for (const id of ['wishPublicName', 'wishPublicBio', 'wishPublicAvatar']) {
      const input = document.getElementById(id); if (input) input.value = '';
    }
    document.getElementById('wishPublicAvatarPreview')?.replaceChildren();
    if (uid) status('wishPublicProfileStatus', 'جارٍ تحميل الملف العام...');
    for (const id of ['wishPublicSearchResults', 'wishFollowingPosts', 'wishOwnVideos', 'wishAuthorVideos', 'wishSharedContent', 'wishFollowers', 'wishFollowing']) {
      const el = document.getElementById(id); if (el) el.replaceChildren();
    }
    if (!uid) {
      status('wishPublicProfileStatus', 'سجّل الدخول لإدارة ملفك العام.');
      status('wishFollowingStatus', 'سجّل الدخول لعرض مقاطع الحسابات التي تتابعها.');
      status('wishOwnVideosStatus', 'سجّل الدخول لعرض مقاطعك.');
      return;
    }
    void loadProfile();
    void loadFollowLists();
    void loadFollowingFeed();
    void loadOwnVideos();
    addStockEditors();
  }
  async function loadProfile() {
    const uid = bridge()?.uid, epoch = bridge()?.epoch;
    if (!uid || !client()) return false;
    try {
      const data = await rpc('wish_profile_get', {});
      if (!current(uid) || epoch !== bridge()?.epoch) return false;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || row.owner_id !== uid || row.viewer_id !== uid || typeof row.display_name !== 'string' ||
          row.display_name.trim().length < 2 || Array.from(row.display_name).length > 35 ||
          typeof row.bio !== 'string' || Array.from(row.bio).length > 280 ||
          !Number.isSafeInteger(row.revision) || row.revision < 0) throw new Error('تعذر التحقق من الملف العام.');
      state.profile = row;
      document.getElementById('wishPublicName').value = row.display_name || '';
      document.getElementById('wishPublicBio').value = row.bio || '';
      const preview = document.getElementById('wishPublicAvatarPreview'); preview.replaceChildren();
      const imageUrl = avatarUrl(row.avatar_path, uid);
      if (imageUrl) { const image = document.createElement('img'); image.src = imageUrl; image.alt = 'صورة ملفك العام'; image.width = 72; image.height = 72; image.loading = 'lazy'; preview.append(image); }
      const name = document.getElementById('authDisplayName');
      if (name && row.display_name) name.textContent = row.display_name;
      status('wishPublicProfileStatus', 'تم تحميل الملف العام.');
      return true;
    } catch (error) { if (current(uid)) status('wishPublicProfileStatus', 'تعذر تحميل الملف العام: ' + (error.message || 'خطأ اتصال'), true); return false; }
  }
  async function saveProfile(event) {
    event?.preventDefault();
    const uid = bridge()?.uid, epoch = bridge()?.epoch, name = document.getElementById('wishPublicName').value.trim(), bio = document.getElementById('wishPublicBio').value.trim();
    const file = document.getElementById('wishPublicAvatar').files?.[0];
    if (!uuid(uid)) return status('wishPublicProfileStatus', 'سجّل الدخول أولًا.', true);
    if (name.length < 2 || name.length > 35 || bio.length > 280) return status('wishPublicProfileStatus', 'تحقق من الاسم والنبذة قبل الحفظ.', true);
    let avatar = state.profile?.avatar_path || null;
    let uploadedPath = null;
    const baseRevision = state.profile?.revision || 0;
    const oldAvatar = state.profile?.avatar_path || null;
    const request = crypto.randomUUID();
    try {
      const verified = await client().auth.getUser();
      if (!current(uid) || epoch !== bridge()?.epoch) return;
      if (verified.error || verified.data?.user?.id !== uid) throw new Error('تعذر تأكيد جلسة الحساب.');
      if (file) {
        if (file.type !== 'image/jpeg' || file.size > 2 * 1024 * 1024) throw new Error('اختر صورة JPG لا تتجاوز 2 ميغابايت.');
        const path = uid + '/' + request + '.jpg';
        const uploaded = await client().storage.from('wish-profile-avatars').upload(path, file, { upsert: false, contentType: 'image/jpeg' });
        if (!current(uid) || epoch !== bridge()?.epoch) return;
        if (uploaded.error) throw uploaded.error;
        uploadedPath = path;
        avatar = path;
      }
      const data = await rpc('wish_profile_save', { p_display_name: name, p_bio: bio, p_avatar_path: avatar, p_expected_revision: baseRevision, p_request_id: request });
      if (!current(uid) || epoch !== bridge()?.epoch) return;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row || row.owner_id !== uid || row.viewer_id !== uid || row.request_id !== request ||
          row.display_name !== name || row.bio !== bio || row.avatar_path !== avatar ||
          row.revision !== baseRevision + 1) throw new Error('تعذر تأكيد حفظ الملف.');
      state.profile = row;
      const title = document.getElementById('authDisplayName'); if (title) title.textContent = row.display_name;
      status('wishPublicProfileStatus', 'تم حفظ الملف العام.');
      if (oldAvatar && oldAvatar !== avatar && new RegExp('^'+uid+'/[0-9a-f-]{36}\\.jpg$','i').test(oldAvatar)) {
        const removed = await client().storage.from('wish-profile-avatars').remove([oldAvatar]);
        if (!current(uid) || epoch !== bridge()?.epoch) return;
        if (removed.error) status('wishPublicProfileStatus', 'تم حفظ الملف، وتعذر تنظيف الصورة السابقة. يمكنك المحاولة لاحقًا.');
      }
    } catch (error) {
      if (current(uid)) {
        try {
          const check = await rpc('wish_profile_get', {});
          if (!current(uid) || epoch !== bridge()?.epoch) return;
          const confirmed = Array.isArray(check) ? check[0] : check;
          if (confirmed?.owner_id === uid && confirmed?.viewer_id === uid && confirmed?.request_id === request &&
              confirmed?.display_name === name && confirmed?.bio === bio && confirmed?.avatar_path === avatar &&
              confirmed?.revision === baseRevision + 1) {
            state.profile = confirmed;
            const title = document.getElementById('authDisplayName'); if (title) title.textContent = confirmed.display_name;
            status('wishPublicProfileStatus', 'تم تأكيد حفظ الملف بعد إعادة التحقق.');
            return;
          }
          if (uploadedPath && confirmed?.avatar_path !== uploadedPath) await client().storage.from('wish-profile-avatars').remove([uploadedPath]);
        } catch {}
        if (current(uid)) {
          status('wishPublicProfileStatus', 'تعذر تأكيد حفظ الملف العام: ' + (error.message || 'خطأ اتصال'), true);
        }
      }
    }
  }
  async function searchAccounts() {
    install();
    const uid = bridge()?.uid, seq = ++state.searchSeq, query = document.getElementById('wishPublicSearch').value.trim();
    if (query.length < 2) return status('wishPublicSearchStatus', 'اكتب حرفين على الأقل.');
    try {
      const data = await rpc('wish_account_search', { p_query: query, p_after_name: null, p_after_id: null, p_limit: 20 });
      if (!current(uid) || seq !== state.searchSeq) return;
      const rows = Array.isArray(data) ? data : [];
      const box = document.getElementById('wishPublicSearchResults'); box.replaceChildren();
      for (const row of rows) {
        if (!uuid(row.owner_id) || row.owner_id === uid) continue;
        const card = document.createElement('article'), title = document.createElement('button');
        const avatar = avatarUrl(row.avatar_path, row.owner_id);
        if (avatar) { const image = document.createElement('img'); image.src = avatar; image.alt = ''; image.width = 48; image.height = 48; image.loading = 'lazy'; card.append(image); }
        title.type = 'button'; title.textContent = row.display_name || 'عضو WISH'; title.onclick = () => openAuthor(row.owner_id);
        const follow = document.createElement('button'); follow.type = 'button'; follow.textContent = state.followed.has(row.owner_id) ? 'إلغاء المتابعة' : 'متابعة'; follow.onclick = async () => { const desired = !state.followed.has(row.owner_id); await setFollow(row.owner_id, desired); if (current(uid)) follow.textContent = desired ? 'إلغاء المتابعة' : 'متابعة'; };
        card.append(title, follow); box.append(card);
      }
      status('wishPublicSearchStatus', rows.length ? 'نتائج البحث' : 'ما لقينا حسابات مطابقة.');
    } catch (error) { if (current(uid) && seq === state.searchSeq) status('wishPublicSearchStatus', 'تعذر البحث: ' + (error.message || 'خطأ اتصال'), true); }
  }
  async function setFollow(id, follow) {
    const uid = bridge()?.uid; if (!uuid(uid) || !uuid(id) || uid === id || state.pending.has(id)) return;
    state.pending.add(id);
    try { await rpc('wish_author_follow_set', { p_author_id: id, p_follow: !!follow }); if (!current(uid)) return; if (follow) state.followed.add(id); else state.followed.delete(id); }
    catch (error) { status('wishPublicSearchStatus', 'تعذر تحديث المتابعة: ' + (error.message || 'خطأ اتصال'), true); }
    finally { state.pending.delete(id); }
  }
  async function loadFollowLists() {
    const uid = bridge()?.uid; if (!uuid(uid)) return;
    for (const [rpcName, targetId, idKey, cursor] of [
      ['wish_author_following_list', 'wishFollowing', 'author_id', 'p_before_author_id'],
      ['wish_author_followers_list', 'wishFollowers', 'follower_id', 'p_before_follower_id'],
    ]) {
      try {
        const rows = await rpc(rpcName, { p_before_created_at: null, [cursor]: null, p_limit: 50 });
        if (!current(uid)) return;
        const box = document.getElementById(targetId); box.replaceChildren();
        for (const row of (Array.isArray(rows) ? rows : [])) {
          const id = row[idKey] || row.owner_id || row.author_id || row.follower_id;
          if (!uuid(id)) continue;
          if (targetId === 'wishFollowing') state.followed.add(id);
          const card = document.createElement('article');
          const button = document.createElement('button'); button.type = 'button'; button.textContent = row.display_name || row.name || 'عضو WISH'; button.onclick = () => openAuthor(id); card.append(button);
          if (targetId === 'wishFollowing') {
            const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'إلغاء المتابعة';
            remove.onclick = async () => { await setFollow(id, false); if (current(uid)) { card.remove(); } };
            card.append(remove);
          }
          box.append(card);
        }
      } catch (error) { if (current(uid)) status(targetId, 'تعذر تحميل القائمة: ' + (error.message || 'خطأ اتصال'), true); }
    }
  }
  async function loadFollowingFeed() {
    const uid = bridge()?.uid, seq = ++state.feedSeq;
    if (!uuid(uid)) return status('wishFollowingStatus', 'سجّل الدخول لعرض مقاطع أتابعهم.', true);
    try {
      const data = await rpc('wish_following_video_feed', { p_before_created_at: null, p_before_video_id: null, p_limit: 12 });
      if (!current(uid) || seq !== state.feedSeq) return;
      const rows = Array.isArray(data) ? data : [], safe = [];
      for (const row of rows) {
        if (!uuid(row.id) || !uuid(row.owner_id) || row.owner_id === uid || state.blocked.has(row.owner_id)) continue;
        const check = await client().from('wish_videos').select('id,owner_id,storage_path').eq('id', row.id).maybeSingle();
        if (!current(uid) || seq !== state.feedSeq) return;
        if (!check.error && check.data?.id === row.id && check.data.owner_id === row.owner_id && check.data.storage_path === row.storage_path) safe.push(row);
      }
      const visible = safe.filter(row => !state.blocked.has(row.owner_id));
      state.posts = visible;
      const box = document.getElementById('wishFollowingPosts'); box.replaceChildren();
      visible.forEach(row => {
        const item = document.createElement('article');
         item.className = 'feedpost'; item.dataset.postId = row.id;
         const post = { ...row, cloud: true, video: client().storage.from('wish-videos').getPublicUrl(row.storage_path).data.publicUrl,
           product: null, product_id: null, interactionReady: false, likeCount: null, commentCount: null, likedByMe: false };
         bridge()?.externalPosts?.set(row.id, post);
        const video = document.createElement('video'); video.controls = true; video.playsInline = true; video.preload = 'metadata';
         video.src = post.video;
        const caption = document.createElement('p'); caption.textContent = row.caption || 'مقطع منشور';
        item.append(video, caption);
         const like = document.createElement('button'); like.className = 'wish-like-button'; like.type = 'button'; like.setAttribute('aria-pressed','false'); like.innerHTML = '♡<span class="wish-social-count">—</span>'; like.onclick = () => window.toggleWishVideoLike?.(row.id);
         const feedback = document.createElement('span'); feedback.className = 'wish-like-feedback'; feedback.setAttribute('role','status');
         const comments = document.createElement('button'); comments.className = 'wish-comments-button'; comments.type = 'button'; comments.innerHTML = '💬<span class="wish-social-count">—</span>'; comments.onclick = () => window.openWishVideoComments?.(row.id);
        const share = document.createElement('button'); share.type = 'button'; share.textContent = 'مشاركة'; share.onclick = () => shareVideo(row.id);
          item.append(like, feedback, comments, share); appendVideoModerationActions(item, row); box.append(item);
      });
       if (visible.length) await bridge()?.loadInteractions?.(visible.map(row => row.id));
      status('wishFollowingStatus', visible.length ? 'تم تحميل أحدث المقاطع.' : 'لا توجد مقاطع متاحة الآن.');
    } catch (error) { if (current(uid)) status('wishFollowingStatus', 'تعذر تحميل المقاطع: ' + (error.message || 'خطأ اتصال'), true); }
  }
  async function loadOwnVideos() {
    const uid = bridge()?.uid, seq = ++state.ownSeq;
    if (!uuid(uid)) return status('wishOwnVideosStatus', 'سجّل الدخول لعرض مقاطعك.', true);
    try {
      const result = await client().from('wish_videos').select('id,owner_id,caption,storage_path,created_at').eq('owner_id', uid).order('created_at', { ascending: false }).limit(50);
      if (!current(uid) || seq !== state.ownSeq) return;
      if (result.error) throw result.error;
      const rows = result.data || []; state.ownPosts = rows;
      const box = document.getElementById('wishOwnVideos'); box.replaceChildren();
      rows.filter(row => row.owner_id === uid).forEach(row => {
        const item = document.createElement('article'), video = document.createElement('video');
         item.className = 'feedpost'; item.dataset.postId = row.id;
         const post = { ...row, cloud: true, product: null, product_id: null, interactionReady: false, likeCount: null, commentCount: null, likedByMe: false };
         bridge()?.externalPosts?.set(row.id, post);
        video.controls = true; video.playsInline = true; video.preload = 'metadata'; video.src = client().storage.from('wish-videos').getPublicUrl(row.storage_path).data.publicUrl;
        const caption = document.createElement('p'); caption.textContent = row.caption || 'مقطع منشور'; item.append(video, caption);
         const like = document.createElement('button'); like.className='wish-like-button'; like.type='button'; like.setAttribute('aria-pressed','false'); like.innerHTML='♡<span class="wish-social-count">—</span>'; like.onclick=()=>window.toggleWishVideoLike?.(row.id);
         const comments=document.createElement('button'); comments.className='wish-comments-button'; comments.type='button'; comments.innerHTML='💬<span class="wish-social-count">—</span>'; comments.onclick=()=>window.openWishVideoComments?.(row.id);
         item.append(like,comments);
        const share = document.createElement('button'); share.textContent = 'مشاركة'; share.onclick = () => shareVideo(row.id);
        const remove = document.createElement('button'); remove.textContent = 'حذف الفيديو'; remove.onclick = () => window.deleteWishCloudVideo?.(row.id);
        item.append(share, remove); box.append(item);
      });
       if (rows.length) await bridge()?.loadInteractions?.(rows.filter(row => row.owner_id === uid).map(row => row.id));
      status('wishOwnVideosStatus', rows.length ? 'مقاطعك المنشورة' : 'ما نشرت مقاطع بعد.');
    } catch (error) { if (current(uid)) status('wishOwnVideosStatus', 'تعذر تحميل مقاطعك: ' + (error.message || 'خطأ اتصال'), true); }
  }
  async function loadProductStocks(ids) {
    const uid = bridge()?.uid;
    if (!uuid(uid)) return false;
    ids = [...new Set(ids.filter(uuid))];
    if (!ids.length) return true;
    try {
      const rows = await rpc('wish_product_stock_state', { p_product_ids: ids });
      if (!current(uid) || !Array.isArray(rows)) return false;
      for (const row of rows) {
        if (uuid(row.product_id) && ids.includes(row.product_id) && row.viewer_id === uid &&
            Number.isSafeInteger(row.quantity) && row.quantity >= 0 && Number.isSafeInteger(row.revision) && row.revision >= 0) {
          state.stock.set(row.product_id, { quantity: row.quantity, revision: row.revision });
        }
      }
      return true;
    } catch { return false; }
  }
  function addStockEditors() {
    const products = bridge()?.products || [], own = products.filter(item => item.type === 'own' && uuid(item.id));
    const newIds = [];
    for (const product of own) {
      const card = [...(document.querySelectorAll('#sellerProducts .seller-product'))].find(el =>
        [...el.querySelectorAll('[data-id]')].some(button => button.dataset.id === product.id));
      if (!card || card.querySelector('[data-wish-stock-editor="'+product.id+'"]')) continue;
      const box = document.createElement('div'); box.className = 'wish-public-feature-card'; box.dataset.wishStockEditor = product.id;
      const label = document.createElement('label'); label.textContent = 'الكمية المتوفرة';
      const input = document.createElement('input'); input.type = 'number'; input.min = '0'; input.max = '1000000'; input.step = '1'; input.setAttribute('aria-label', 'الكمية المتوفرة');
      input.value = state.stock.get(product.id)?.quantity ?? '';
      const save = document.createElement('button'); save.type = 'button'; save.textContent = 'حفظ الكمية';
      const msg = document.createElement('p'); msg.setAttribute('role', 'status');
      save.onclick = async () => {
        const qty = Number(input.value), row = state.stock.get(product.id), uid = bridge()?.uid;
        if (!uuid(uid) || !Number.isSafeInteger(qty) || qty < 0 || qty > 1000000 || !row) { msg.textContent = 'اكتب كمية صحيحة ثم حدّث بيانات المخزون.'; return; }
        save.disabled = true;
        try {
          const request = crypto.randomUUID();
          const data = await rpc('wish_product_stock_save', { p_product_id: product.id, p_quantity: qty, p_expected_revision: row.revision, p_request_id: request });
          if (!current(uid)) return;
          const saved = Array.isArray(data) ? data[0] : data;
          if (saved?.product_id !== product.id || saved?.request_id !== request || saved?.quantity !== qty || saved?.revision !== row.revision + 1) throw new Error('تعذر تأكيد تحديث المخزون.');
          state.stock.set(product.id, { quantity: qty, revision: saved.revision }); msg.textContent = 'تم حفظ الكمية.';
        } catch (error) { if (current(uid)) msg.textContent = 'تعذر حفظ الكمية: ' + (error.message || 'خطأ اتصال'); }
        finally { save.disabled = false; }
      };
      box.append(label, input, save, msg); card.append(box); newIds.push(product.id);
    }
    if (newIds.length) void loadProductStocks(newIds).then(() => {
      for (const id of newIds) {
        const input = document.querySelector('[data-wish-stock-editor="'+id+'"] input');
        const row = state.stock.get(id);
        if (input && row) input.value = String(row.quantity);
      }
    });
  }
  async function shareVideo(id) {
    if (!uuid(id)) return;
    const url = new URL('https://salem832.github.io/Wish-app/');
    url.searchParams.set('wish_video', id);
    try {
      if (typeof navigator.clipboard?.writeText !== 'function') throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url.href);
      bridge()?.toast('تم نسخ رابط المقطع.');
    } catch {
      window.prompt('انسخ رابط المقطع', url.href);
    }
  }
  function avatarUrl(path, owner) {
    if (!uuid(owner) || typeof path !== 'string' ||
        !new RegExp('^' + owner + '/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\\.jpg$','i').test(path)) return '';
    return client()?.storage.from('wish-profile-avatars').getPublicUrl(path).data.publicUrl || '';
  }
  function addShareButtons() {
    document.querySelectorAll('#posts .feedpost[data-post-id]').forEach(card => {
      if (card.querySelector('.wish-share-link')) return;
      const id = card.dataset.postId; if (!uuid(id)) return;
      const button = card.querySelector('.side button[onclick="shareDemo()"]');
      if (!button) return;
      button.removeAttribute('onclick');
      button.classList.add('wish-share-link');
      button.type = 'button';
      button.setAttribute('aria-label', 'مشاركة المقطع');
      button.onclick = () => shareVideo(id);
    });
  }
  function appendVideoModerationActions(card, post) {
    const uid = bridge()?.uid, epoch = bridge()?.epoch;
    if (!uuid(uid) || !uuid(post.id) || !uuid(post.owner_id) || post.owner_id === uid || state.blocked.has(post.owner_id)) return;
    const controls = document.createElement('div'); controls.className = 'wish-video-safety-actions';
    const report = document.createElement('button');
    report.type = 'button'; report.className = 'btn small secondary wish-report-video';
    report.dataset.videoId = post.id; report.textContent = '⚑ إبلاغ خاص';
    report.setAttribute('aria-label', 'إبلاغ خاص عن الفيديو');
    report.onclick = () => {
      if (card.isConnected && sameSession(uid, epoch)) window.openWishContentReport?.('video', post.id);
    };
    const block = document.createElement('button');
    block.type = 'button'; block.className = 'btn small secondary wish-block-video-user';
    block.dataset.userId = post.owner_id; block.textContent = '🚫 حظر الحساب';
    block.setAttribute('aria-label', 'حظر صاحب الفيديو');
    block.onclick = () => {
      if (card.isConnected && sameSession(uid, epoch)) void window.blockWishUser?.(post.owner_id);
    };
    controls.append(report, block); card.append(controls);
  }
  function hideBlockedAuthor(authorId, expectedUid) {
    if (!current(expectedUid) || !uuid(authorId) || authorId === expectedUid) return;
    state.blocked.add(authorId);
    const removed = new Set();
    for (const [id, post] of bridge()?.externalPosts || []) {
      if (post.owner_id === authorId) { removed.add(id); bridge().externalPosts.delete(id); }
    }
    state.posts = state.posts.filter(post => post.owner_id !== authorId);
    let sharedRemoved = false;
    document.querySelectorAll('.feedpost[data-post-id]').forEach(card => {
      if (!removed.has(card.dataset.postId)) return;
      if (card.closest('#wishSharedContent')) sharedRemoved = true;
      card.querySelectorAll('video').forEach(video => video.pause());
      card.remove();
    });
    if (sharedRemoved) status('wishSharedStatus', 'تم حظر صاحب هذا المقطع. يمكنك إدارة الحظر من «حسابي».');
    if (window.__wishPublicAuthorId === authorId) {
      const follow = document.getElementById('wishFollowToggle'); if (follow) follow.hidden = true;
      status('wishAuthorBio', 'تم حظر هذا الحساب وإخفاء مقاطعه.');
    }
  }
  function syncBlockedAuthors(ids, expectedUid) {
    if (!current(expectedUid)) return;
    state.blocked.clear();
    ids.forEach(id => hideBlockedAuthor(id, expectedUid));
  }
  function openProfile() { install(); bridge()?.openPage('profile'); }
  async function openAuthor(id) {
    if (!uuid(id)) return;
    const uid = bridge()?.uid; window.__wishPublicAuthorId = id; bridge()?.openPage('wish-public-author');
    try {
      const profileResponse = await client().rpc('wish_profile_cards', { p_owner_ids: [id] });
      if (profileResponse.error) throw profileResponse.error;
      const data = profileResponse.data;
      if (uid && !current(uid)) return;
      const row = Array.isArray(data) ? data.find(item => item.owner_id === id) : null;
      document.getElementById('wishAuthorName').textContent = row?.display_name || 'عضو WISH';
      document.getElementById('wishAuthorBio').textContent = row?.bio || '';
      const avatar = avatarUrl(row?.avatar_path, id);
      if (avatar) { const image = document.createElement('img'); image.src = avatar; image.alt = 'صورة الحساب'; document.getElementById('wishAuthorName').before(image); }
      const button = document.getElementById('wishFollowToggle');
      if (uid && uid !== id && !state.blocked.has(id)) {
        const followResponse = await client().rpc('wish_author_follow_state', { p_author_ids: [id] });
        if (followResponse.error) throw followResponse.error;
        if (!current(uid)) return;
        const following = Array.isArray(followResponse.data) && followResponse.data[0]?.is_following === true;
        button.textContent = following ? 'إلغاء المتابعة' : 'متابعة';
        button.onclick = async () => { await setFollow(id, !following); if (current(uid)) button.textContent = following ? 'متابعة' : 'إلغاء المتابعة'; };
      } else button.hidden = true;
      const result = await client().from('wish_videos').select('id,owner_id,caption,storage_path,created_at').eq('owner_id', id).order('created_at', { ascending: false }).limit(12);
      if (uid && !current(uid)) return;
      if (result.error) throw result.error;
      const box = document.getElementById('wishAuthorVideos'); box.replaceChildren();
      (result.data || []).filter(post => post.owner_id === id && !state.blocked.has(id)).forEach(post => {
        const item = document.createElement('article'), video = document.createElement('video');
         item.className = 'feedpost'; item.dataset.postId = post.id;
         bridge()?.externalPosts?.set(post.id, { ...post, cloud: true, product: null, product_id: null, interactionReady: false, likeCount: null, commentCount: null, likedByMe: false });
        video.controls = true; video.playsInline = true; video.preload = 'metadata';
        video.src = client().storage.from('wish-videos').getPublicUrl(post.storage_path).data.publicUrl;
        const caption = document.createElement('p'); caption.textContent = post.caption || 'مقطع منشور';
         const like = document.createElement('button'); like.className='wish-like-button'; like.type='button'; like.setAttribute('aria-pressed','false'); like.innerHTML='♡<span class="wish-social-count">—</span>'; like.onclick=()=>window.toggleWishVideoLike?.(post.id);
         const comments = document.createElement('button'); comments.className='wish-comments-button'; comments.type='button'; comments.innerHTML='💬<span class="wish-social-count">—</span>'; comments.onclick=()=>window.openWishVideoComments?.(post.id);
        const share = document.createElement('button'); share.type = 'button'; share.textContent = 'مشاركة'; share.onclick = () => shareVideo(post.id);
          item.append(video, caption, like, comments, share); appendVideoModerationActions(item, post);
        if (uid && uid === id) { const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'حذف الفيديو'; remove.onclick = () => window.deleteWishCloudVideo?.(post.id); item.append(remove); }
        box.append(item);
      });
       if (result.data?.length) await bridge()?.loadInteractions?.(result.data.filter(post => post.owner_id === id).map(post => post.id));
    } catch (error) { status('wishAuthorBio', 'تعذر تحميل الملف العام: ' + (error.message || 'خطأ اتصال'), true); }
  }
  function back() { bridge()?.openPage('profile'); }
  function onPageChange(id) {
    if (id !== 'wish-public-author' && id !== 'wish-shared-video') {
      document.querySelectorAll('#wishAuthorVideos video,#wishSharedContent video').forEach(video => { if (!video.paused) video.pause(); });
    }
  }
  function checkSharedRoute() {
    const id = new URLSearchParams(location.search).get('wish_video');
    if (!id) return;
    install();
    const content = document.getElementById('wishSharedContent');
    content.querySelectorAll('video').forEach(video => video.pause());
    content.replaceChildren();
    window.dismissWishWelcome?.({ remember: false });
    bridge()?.openPage('wish-shared-video');
    status('wishSharedStatus', 'جار تحميل المقطع...');
    if (!uuid(id)) { status('wishSharedStatus', 'رابط المقطع غير صالح.', true); bridge()?.openPage('wish-shared-video'); return; }
    const uid = bridge()?.uid, epoch = bridge()?.epoch, seq = ++state.ownSeq;
     return client()?.from('wish_videos').select('id,owner_id,caption,storage_path,created_at,product_id').eq('id', id).maybeSingle().then(async result => {
      if (!sameSession(uid, epoch) || seq !== state.ownSeq) return;
      if (result.error) throw result.error;
      if (!result.data) { status('wishSharedStatus', 'المقطع غير متاح.'); return false; }
      const row = result.data;
      if (state.blocked.has(row.owner_id)) { status('wishSharedStatus', 'المقطع غير متاح بسبب حظر الحساب.'); return; }
      const parts = String(row.storage_path || '').split('/');
      if (!uuid(row.owner_id) || parts.length !== 2 || parts[0] !== row.owner_id ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.mp4$/i.test(parts[1])) {
        status('wishSharedStatus', 'المقطع غير متاح.'); return;
      }
      const box = document.getElementById('wishSharedContent');
      box.replaceChildren();
       const card = document.createElement('article'); card.className = 'feedpost'; card.dataset.postId = row.id;
       const post = { ...row, cloud: true, product: null, interactionReady: false, likeCount: null, commentCount: null, likedByMe: false };
       bridge()?.externalPosts?.set(row.id, post);
      const video = document.createElement('video'); video.controls = true; video.playsInline = true; video.preload = 'metadata';
      video.src = client().storage.from('wish-videos').getPublicUrl(row.storage_path).data.publicUrl;
       const caption = document.createElement('p'); caption.textContent = row.caption || 'مقطع منشور'; card.append(video, caption);
       const like = document.createElement('button'); like.className='wish-like-button'; like.type='button'; like.setAttribute('aria-pressed','false'); like.innerHTML='♡<span class="wish-social-count">—</span>'; like.onclick=()=>window.toggleWishVideoLike?.(row.id);
       const comments = document.createElement('button'); comments.className='wish-comments-button'; comments.type='button'; comments.innerHTML='💬<span class="wish-social-count">—</span>'; comments.onclick=()=>window.openWishVideoComments?.(row.id);
        card.append(like,comments); appendVideoModerationActions(card, row); box.append(card);
       if (uuid(row.product_id)) {
         const product = await bridge()?.loadPublishedProduct?.(row.product_id);
         if (!sameSession(uid, epoch) || seq !== state.ownSeq) return;
         const productBox = document.createElement('div');
         if (product) {
           const title = document.createElement('p'); title.textContent = 'المنتج المرتبط: ' + product.name;
           productBox.append(title);
           const purchase = document.createElement('div'); purchase.innerHTML = bridge()?.merchantPurchaseMarkup?.(product) || '';
           productBox.append(purchase);
         } else {
           const unavailable = document.createElement('p'); unavailable.textContent = 'المنتج المرتبط غير منشور أو غير متاح.';
           productBox.append(unavailable);
         }
          card.append(productBox);
       }
      if (uuid(row.id)) {
         // The shared card already has the comments control and count.
      }
      status('wishSharedStatus', 'المقطع متاح للمشاهدة.');
       await bridge()?.loadInteractions?.([row.id]);
      bridge()?.openPage('wish-shared-video');
      return true;
     }).catch(error => {
       if (sameSession(uid, epoch) && seq === state.ownSeq) {
         status('wishSharedStatus', 'تعذر تحميل المقطع أو المنتج المرتبط: ' + (error.message || 'خطأ اتصال'), true);
         window.wishConnectionReadFailed?.(error);
       }
       return false;
     });
  }
  window.WishPublicFeatures = { install, authChanged, loadProfile, saveProfile, searchAccounts, setFollow, loadFollowingFeed, loadOwnVideos, loadProductStocks, stockFor: id => state.stock.get(id) || null, addStockEditors, shareVideo, openProfile, openAuthor, back, onPageChange, checkSharedRoute, hideBlockedAuthor, syncBlockedAuthors, removeVideo: id => { state.ownPosts = state.ownPosts.filter(post => post.id !== id); document.querySelectorAll('.feedpost[data-post-id]').forEach(card => { if (card.dataset.postId === id) card.remove(); }); } };
  install();
  authChanged({ user: { id: bridge()?.uid } });
  document.getElementById('wishFollowingRefresh').click();
  document.getElementById('wishOwnVideosRefresh').click();
  checkSharedRoute();
})();
