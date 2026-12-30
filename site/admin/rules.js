// Правила доступа Firebase — те же, что в firestore.rules (тест следит, чтобы совпадали).
// Админка показывает их владелице, если сайт ещё не разрешён в Firebase.
export const RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    // Каждый пользователь видит и меняет только свои данные.
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    // Сайт автора: читать может любой посетитель, менять — только владелица.
    // Первый вход в админку записывает её в site/owner, потом владельца не поменять.
    function siteOwner() {
      return request.auth != null
        && exists(/databases/$(database)/documents/site/owner)
        && get(/databases/$(database)/documents/site/owner).data.uid == request.auth.uid;
    }
    match /site/{doc} {
      allow read: if true;
      allow create: if (doc == 'owner' && request.auth != null && request.resource.data.uid == request.auth.uid)
        || (doc != 'owner' && siteOwner());
      allow update, delete: if doc != 'owner' && siteOwner();
    }
    // Drafts, future notes and editorial settings are owner-only. The public copy is readable only after its timestamp.
    function houseOpen() {
      return exists(/databases/$(database)/documents/site_house_settings/main)
        && get(/databases/$(database)/documents/site_house_settings/main).data.visible == true;
    }
    match /site_house_owner/{doc} {
      allow read: if doc == 'main' && siteOwner();
      allow create, update: if doc == 'main' && siteOwner()
        && request.resource.data.keys().hasOnly(['visible', 'announcement', 'updatedAt'])
        && request.resource.data.visible is bool
        && request.resource.data.announcement is string
        && request.resource.data.announcement.size() <= 3000
        && request.resource.data.updatedAt == request.time;
    }
    match /site_house_settings/{doc} {
      allow get: if doc == 'main';
      allow create, update: if doc == 'main' && siteOwner()
        && request.resource.data.keys().hasOnly(['visible', 'announcement'])
        && request.resource.data.visible is bool
        && request.resource.data.visible == getAfter(/databases/$(database)/documents/site_house_owner/main).data.visible
        && request.resource.data.announcement is string
        && request.resource.data.announcement == (request.resource.data.visible
            ? getAfter(/databases/$(database)/documents/site_house_owner/main).data.announcement : '');
    }
    match /site_house_notes/{id} {
      function publicationPath() {
        return /databases/$(database)/documents/site_house_public_notes/$(id);
      }
      function hasCurrentProjection() {
        let projection = getAfter(publicationPath()).data;
        return projection.title == request.resource.data.title
          && projection.text == request.resource.data.text
          && projection.publishAt == request.resource.data.publishAt;
      }
      allow read: if siteOwner();
      allow delete: if siteOwner() && !existsAfter(publicationPath());
      allow create, update: if siteOwner()
        && request.resource.data.keys().hasOnly(['title', 'text', 'status', 'publishAt', 'updatedAt'])
        && request.resource.data.title is string && request.resource.data.title.size() <= 160
        && request.resource.data.text is string && request.resource.data.text.size() <= 60000
        && request.resource.data.updatedAt == request.time
        && ((request.resource.data.status == 'draft' && request.resource.data.publishAt == null && !existsAfter(publicationPath()))
          || (request.resource.data.status in ['scheduled', 'published']
            && request.resource.data.title.size() > 0 && request.resource.data.text.size() > 0
            && request.resource.data.publishAt is timestamp && hasCurrentProjection()
            && (request.resource.data.status != 'published' || request.resource.data.publishAt <= request.time)));
    }
    match /site_house_public_notes/{id} {
      function projected() {
        let draft = getAfter(/databases/$(database)/documents/site_house_notes/$(id)).data;
        return draft.status in ['scheduled', 'published']
          && request.resource.data.title == draft.title
          && request.resource.data.text == draft.text
          && request.resource.data.publishAt == draft.publishAt;
      }
      function isDue() {
        return houseOpen() && resource.data.publishAt <= request.time;
      }
      allow get: if siteOwner() || isDue();
      allow list: if siteOwner() || (request.query.limit <= 100 && isDue());
      allow delete: if siteOwner();
      allow create, update: if siteOwner()
        && request.resource.data.keys().hasOnly(['title', 'text', 'publishAt'])
        && request.resource.data.publishAt is timestamp && projected();
    }

    // Chapters of the first Vysotka novel. The existing site/* wildcard is
    // public, so no future chapter or key is ever written there.
    function chapterOwnerPath(id) {
      return /databases/$(database)/documents/site_house_roman_queue/$(id);
    }
    function chapterReleasePath(id) {
      return /databases/$(database)/documents/site_house_roman_release/$(id);
    }
    function validChapter(id, d) {
      return id.matches('^vysotka-01-c[0-9]{4}$')
        && d.keys().hasOnly(['book','ordinal','publishAt','approved','key','iv','ciphertext','digest'])
        && d.book == 'vysotka-01' && d.ordinal is int && d.ordinal >= 2 && d.ordinal <= 100
        && d.publishAt is timestamp && d.approved == true
        && d.key is string && d.key.matches('^[A-Za-z0-9+/]{43}=$')
        && d.iv is string && d.iv.matches('^[A-Za-z0-9+/]{16}$')
        && d.ciphertext is string && d.ciphertext.size() > 0 && d.ciphertext.size() <= 300000
        && d.digest is string && d.digest.matches('^[0-9a-f]{64}$');
    }
    match /site_house_roman_queue/{id} {
      allow read: if siteOwner();
      allow create: if siteOwner() && validChapter(id, request.resource.data)
        && request.resource.data.publishAt > request.time
        && existsAfter(chapterReleasePath(id))
        && getAfter(chapterReleasePath(id)).data == request.resource.data;
      allow update: if false;
      allow delete: if siteOwner() && resource.data.publishAt > request.time
        && !existsAfter(chapterReleasePath(id));
    }
    match /site_house_roman_release/{id} {
      // Both the encryption key and sealed body stay inaccessible until the
      // actual server request time, even with a forged local time or direct URL.
      allow get: if siteOwner() || (houseOpen() && resource.data.approved == true
        && resource.data.publishAt <= request.time);
      allow list: if siteOwner();
      allow create: if siteOwner() && validChapter(id, request.resource.data)
        && request.resource.data.publishAt > request.time
        && existsAfter(chapterOwnerPath(id))
        && getAfter(chapterOwnerPath(id)).data == request.resource.data;
      allow update: if false;
      allow delete: if siteOwner() && resource.data.publishAt > request.time
        && !existsAfter(chapterOwnerPath(id));
    }

    match /site_img/{id} {
      allow read: if true;
      allow write: if siteOwner();
    }
    // Подписчики сайта: оставить почту может любой посетитель, читать и удалять — только владелица
    match /site_subs/{id} {
      allow create: if request.resource.data.keys().hasOnly(['email', 'at', 'src', 'consent', 'name'])
        && (!('name' in request.resource.data) || (request.resource.data.name is string && request.resource.data.name.size() < 80))
        && request.resource.data.email is string
        && request.resource.data.email.size() < 200
        && request.resource.data.email.matches('^[^@ ]+@[^@ ]+[.][^@ ]+$')
        && request.resource.data.consent == true;
      allow read, update, delete: if siteOwner();
    }
    // Розыгрыш по пятницам: читательница с кабинетом записывает только себя (какую книгу хочет);
    // все записи, промокоды и победы видит владелица; победительница видит только свою победу
    match /site_raffle/{uid} {
      allow read, delete: if (request.auth != null && request.auth.uid == uid) || siteOwner();
      allow create, update: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['uid', 'email', 'name', 'book', 'at'])
        && request.resource.data.uid == uid
        && request.resource.data.book is string && request.resource.data.book.size() < 100
        && request.resource.data.name is string && request.resource.data.name.size() < 80;
    }
    match /site_wins/{id} {
      allow read: if siteOwner() || (request.auth != null && resource.data.uid == request.auth.uid);
      allow write: if siteOwner();
    }
    match /site_codes/{id} {
      allow read, write: if siteOwner();
    }
  }
}
`;
