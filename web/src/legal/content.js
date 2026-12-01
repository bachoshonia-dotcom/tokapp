// Privacy Policy and Terms of Use. Written to match what TokApp actually does.
// Fill in OPERATOR and CONTACT_EMAIL in ./config.js before promoting the app.
// Georgian and English are full versions; other interface languages show English.
import { CONTACT_EMAIL, OPERATOR, UPDATED } from './config';

const contact = CONTACT_EMAIL || '[contact email]';

export const LEGAL = {
  ka: {
    privacy: {
      title: 'კონფიდენციალურობის პოლიტიკა',
      intro: `ეს პოლიტიკა აღწერს, რა ინფორმაციას აგროვებს TokApp (შემდგომში „ჩვენ“), რისთვის იყენებს და რა უფლებები გაქვთ. სერვისს მართავს: ${OPERATOR}. ბოლო განახლება: ${UPDATED}.`,
      sections: [
        ['რა ინფორმაციას ვინახავთ', [
          'ანგარიში: სახელი, ელ-ფოსტა და პაროლი. პაროლს ღია სახით არ ვინახავთ — მხოლოდ მის დაშიფრულ ჰეშს (bcrypt).',
          'პროფილი: ის, რასაც თავად მიუთითებთ — ფოტო, ქავერი, ბიოგრაფია, ქალაქი, მშობლიური ქალაქი, სქესი, დაბადების დღე, ურთიერთობა, ოჯახის წევრები, სამსახური, განათლება, ბმულები და საკონტაქტო ინფორმაცია. დაბადების დღის, ურთიერთობის, ოჯახის და კონტაქტების ხილვადობას თქვენ ირჩევთ (საჯარო / მეგობრები / მხოლოდ მე). პარტნიორი ან ნათესავი პროფილზე მხოლოდ მისი დადასტურების შემდეგ ჩნდება.',
          'კონტენტი: პოსტები, ფოტოები, ვიდეოები, კომენტარები, რეაქციები, ისტორიები, ჯგუფები, მეგობრობა და დაბლოკვები.',
          'მესიჯები: ტექსტი, ფოტოები და ხმოვანი შეტყობინებები ინახება ჩვენს სერვერზე, რომ მიმღებმა მიიღოს. მესიჯები არ არის დაშიფრული „ბოლოდან ბოლომდე“ (end-to-end).',
          'ზარები: ხმა და ვიდეო პირდაპირ თქვენს მოწყობილობებს შორის გადაიცემა და არ იწერება. ვინახავთ მხოლოდ ზარის ჩანაწერს: ვინ ვის დაურეკა, როდის და რამდენ ხანს.',
          'პარამეტრები: ენა, თემა, აქტიურობის სტატუსი, პოსტების აუდიტორია, შეტყობინებების გამოწერა.',
          'ტექნიკური: IP მისამართი და მოთხოვნების ჟურნალი ჰოსტინგის პროვაიდერთან. ბრაუზერში ვინახავთ შესვლის ტოკენს, ენას და თემას (localStorage).',
        ]],
        ['რისთვის ვიყენებთ', [
          'სერვისის მუშაობისთვის: პროფილის, ფიდის, ჩატის, ზარების და შეტყობინებების საჩვენებლად.',
          'უსაფრთხოებისთვის: შესვლის დაცვა, ბოროტად გამოყენების აღკვეთა, პაროლის აღდგენა.',
          'ჩვენ არ ვყიდით თქვენს მონაცემებს, არ ვიყენებთ სარეკლამო თვალთვალს და არ ვაზიარებთ მას რეკლამის მიზნით.',
        ]],
        ['ვინ ხედავს თქვენს ინფორმაციას', [
          'წევრების სრული სია არავისთვის ჩანს. თქვენი სახელი და პროფილის ფოტო ჩანს მას, ვინც სახელით მოგძებნით, ან თქვენი მეგობრების მეგობრებს „შეიძლება იცნობდეთ“-ში. პოსტებს ხედავს ის აუდიტორია, რომელსაც აირჩევთ (საჯარო / მეგობრები / მხოლოდ მე); საჯარო პოსტები ფიდში ჩნდება თქვენი მეგობრების მეგობრებთანაც.',
          'მესიჯებს ხედავენ ჩატის მონაწილეები. ადმინისტრატორები ხედავენ ყველა მომხმარებელს, მათ აქტიურობას და ყველა პოსტს (მათ შორის „მეგობრები“ და „მხოლოდ მე“) და ამას იყენებენ მხოლოდ სერვისის მუშაობის, უსაფრთხოების, რეპორტების განხილვის ან კანონის მოთხოვნის შემთხვევაში.',
          'დაბლოკილი ადამიანი ვეღარ ხედავს თქვენს პროფილს და ვერ გიკავშირდებათ.',
          'რეპორტები: როცა რამეს არეპორტებთ, მიზეზს, კომენტარს და იმას, ვინ დაარეპორტა, ხედავენ მხოლოდ ადმინისტრატორები — დარეპორტებული ადამიანი ამას ვერ გაიგებს.',
        ]],
        ['მესამე მხარის სერვისები', [
          'ჰოსტინგი: Render.com — სერვერი და ფაილები შეიძლება მდებარეობდეს საქართველოს ფარგლებს გარეთ.',
          'Push-შეტყობინებები: თქვენი ბრაუზერის push-სერვისი (მაგ. Google, Apple, Mozilla). შეტყობინების შინაარსი Web Push სტანდარტით დაშიფრულია.',
          'ზარის დაკავშირება: Google-ის STUN სერვერი ხედავს თქვენს IP მისამართს ზარის დამყარებისას.',
          'ელ-ფოსტა: პაროლის აღდგენის წერილები იგზავნება ელ-ფოსტის პროვაიდერის მეშვეობით.',
        ]],
        ['შენახვის ვადა და წაშლა', [
          'მონაცემებს ვინახავთ, სანამ ანგარიში არსებობს. ისტორიები სხვებისთვის ჩანს 24 საათი.',
          'ანგარიშის წაშლა შეგიძლიათ პარამეტრებიდან. იშლება პროფილი, პოსტები, კომენტარები, მესიჯები, მეგობრობა და თქვენ მიერ ატვირთული ფაილები.',
          'მესიჯის „წაშლა ყველასთვის“ შლის მის შინაარსს ჩატის ყველა მონაწილესთან.',
        ]],
        ['თქვენი უფლებები', [
          'შეგიძლიათ ნახოთ და შეცვალოთ თქვენი მონაცემები პროფილში და პარამეტრებში, წაშალოთ კონტენტი ან მთლიანად ანგარიში.',
          `მონაცემების ასლის მოთხოვნისთვის ან სხვა საკითხზე მოგვწერეთ: ${contact}. ევროკავშირის მომხმარებლებს აქვთ GDPR-ით გათვალისწინებული ყველა უფლება.`,
        ]],
        ['ასაკი', ['TokApp განკუთვნილია 16 წლის და უფროსი ასაკის ადამიანებისთვის.']],
        ['უსაფრთხოება', ['კავშირი დაცულია HTTPS-ით, პაროლები ჰეშირებულია. მიუხედავად ამისა, ინტერნეტით გადაცემის ვერც ერთი მეთოდი 100%-ით დაცული არ არის — გამოიყენეთ ძლიერი პაროლი.']],
        ['ცვლილებები', ['პოლიტიკის მნიშვნელოვანი ცვლილების შემთხვევაში შეგატყობინებთ აპში. სერვისის გამოყენების გაგრძელება ნიშნავს ახალ ვერსიაზე თანხმობას.']],
        ['კონტაქტი', [`${OPERATOR} · ${contact}`]],
      ],
    },
    terms: {
      title: 'გამოყენების წესები',
      intro: `TokApp-ზე რეგისტრაციით ეთანხმებით ამ წესებს. სერვისს მართავს: ${OPERATOR}. ბოლო განახლება: ${UPDATED}.`,
      sections: [
        ['ანგარიში', [
          'უნდა იყოთ მინიმუმ 16 წლის.',
          'მიუთითეთ ნამდვილი სახელი და არ გამოიყენოთ სხვისი ვინაობა.',
          'პასუხისმგებელი ხართ თქვენი პაროლის დაცულობაზე და ანგარიშით შესრულებულ ქმედებებზე.',
        ]],
        ['თქვენი კონტენტი', [
          'რასაც აქვეყნებთ, თქვენ გეკუთვნით. გამოქვეყნებით გვაძლევთ ნებართვას, შევინახოთ და ვაჩვენოთ ის იმ აუდიტორიას, რომელსაც თქვენ აირჩევთ — მხოლოდ სერვისის მუშაობისთვის.',
          'აქვეყნეთ მხოლოდ ის, რისი უფლებაც გაქვთ (საავტორო უფლებები, სხვა ადამიანების ფოტოები).',
        ]],
        ['აკრძალულია', [
          'უკანონო კონტენტი; არასრულწლოვნების ნებისმიერი სექსუალური კონტენტი (დაუყოვნებლივ ეცნობება სამართალდამცავებს).',
          'შევიწროება, მუქარა, ბულინგი, სიძულვილის ენა, ძალადობისკენ მოწოდება.',
          'სხვისი პირადი ინფორმაციის ან ინტიმური გამოსახულების გავრცელება თანხმობის გარეშე.',
          'სპამი, თაღლითობა, ყალბი ანგარიშები, მავნე პროგრამები, სხვისი ანგარიშის გატეხვის მცდელობა.',
          'სერვისის ავტომატური შეგროვება (scraping) ან მისი მუშაობის შეფერხება.',
        ]],
        ['მოდერაცია', [
          'შეგვიძლია წავშალოთ წესების დამრღვევი კონტენტი და შევზღუდოთ ან დავბლოკოთ ანგარიში.',
          'წესების დარღვევა შეგიძლიათ დაარეპორტოთ პოსტის, კომენტარის ან პროფილის მენიუდან (🚩).',
          'დარღვევის შემთხვევაში დაბლოკეთ ადამიანი და შეგვატყობინეთ: ' + contact,
        ]],
        ['სერვისი', [
          'TokApp მოგეწოდებათ „როგორც არის“. ვცდილობთ, იმუშაოს შეუფერხებლად, მაგრამ ვერ გპირდებით უწყვეტ მუშაობას ან მონაცემების დაკარგვისგან სრულ დაცვას.',
          'კანონით დაშვებულ ფარგლებში არ ვართ პასუხისმგებელი არაპირდაპირ ზიანზე, რომელიც სერვისის გამოყენებით შეიძლება მიიღოთ.',
          'შეგვიძლია შევცვალოთ ან შევაჩეროთ სერვისის ნაწილი.',
        ]],
        ['ანგარიშის დახურვა', ['ანგარიშის წაშლა ნებისმიერ დროს შეგიძლიათ პარამეტრებიდან.']],
        ['ცვლილებები და კანონი', ['წესების ცვლილებისას შეგატყობინებთ აპში. ამ წესებზე ვრცელდება საქართველოს კანონმდებლობა.']],
        ['კონტაქტი', [`${OPERATOR} · ${contact}`]],
      ],
    },
  },
  en: {
    privacy: {
      title: 'Privacy Policy',
      intro: `This policy explains what information TokApp ("we") collects, why, and what rights you have. The service is operated by ${OPERATOR}. Last updated: ${UPDATED}.`,
      sections: [
        ['What we store', [
          'Account: name, email and password. We never store your password in plain text — only a one-way hash (bcrypt).',
          'Profile: whatever you choose to add — photo, cover, bio, city, hometown, gender, birthday, relationship, family members, work, education, links and contact info. You choose who sees your birthday, relationship, family and contact info (Public / Friends / Only me). A partner or relative appears on your profile only after they confirm.',
          'Content: posts, photos, videos, comments, reactions, stories, groups, friendships and blocks.',
          'Messages: text, photos and voice messages are stored on our server so they can be delivered. Messages are not end-to-end encrypted.',
          'Calls: audio and video travel directly between your devices and are not recorded. We only keep a call record: who called whom, when and for how long.',
          'Settings: language, theme, activity status, default post audience, notification subscriptions.',
          'Technical: IP addresses and request logs at our hosting provider. Your browser stores your login token, language and theme (localStorage).',
        ]],
        ['How we use it', [
          'To run the service: showing profiles, the feed, chats, calls and notifications.',
          'For security: protecting logins, preventing abuse, password resets.',
          'We do not sell your data, we do not use advertising trackers and we do not share your data for advertising.',
        ]],
        ['Who can see your information', [
          'Nobody can see the full list of members. Your name and profile picture are visible to people who search for you by name, and to friends of your friends in “People you may know”. Posts are visible to the audience you choose (Public / Friends / Only me); public posts can also appear in the feed of your friends’ friends.',
          'Messages are visible to the people in the chat. Administrators can see all members, their activity and all posts (including “Friends” and “Only me”) and use this only to operate the service, for security, to review reports, or when required by law.',
          'People you block can no longer see your profile or contact you.',
          'Reports: when you report something, the reason, your comment and who reported it are visible only to administrators — the reported person is not told who reported them.',
        ]],
        ['Third-party services', [
          'Hosting: Render.com — servers and files may be located outside Georgia.',
          "Push notifications: your browser's push service (e.g. Google, Apple, Mozilla). Notification content is encrypted under the Web Push standard.",
          'Call setup: a Google STUN server sees your IP address while a call is being connected.',
          'Email: password reset emails are sent through an email provider.',
        ]],
        ['Retention and deletion', [
          'We keep your data while your account exists. Stories are visible to others for 24 hours.',
          'You can delete your account in Settings. This deletes your profile, posts, comments, messages, friendships and the files you uploaded.',
          '"Delete for everyone" removes a message\'s content for everyone in the chat.',
        ]],
        ['Your rights', [
          'You can view and edit your data in your profile and settings, delete content, or delete your whole account.',
          `To request a copy of your data or for any other question, write to ${contact}. Users in the EU have all rights under the GDPR.`,
        ]],
        ['Age', ['TokApp is intended for people aged 16 and over.']],
        ['Security', ['Connections use HTTPS and passwords are hashed. Still, no method of transmission over the internet is 100% secure — please use a strong password.']],
        ['Changes', ['We will notify you in the app about important changes to this policy. Continuing to use the service means you accept the new version.']],
        ['Contact', [`${OPERATOR} · ${contact}`]],
      ],
    },
    terms: {
      title: 'Terms of Use',
      intro: `By signing up for TokApp you agree to these terms. The service is operated by ${OPERATOR}. Last updated: ${UPDATED}.`,
      sections: [
        ['Your account', [
          'You must be at least 16 years old.',
          "Use your real name and don't impersonate anyone.",
          'You are responsible for keeping your password safe and for activity on your account.',
        ]],
        ['Your content', [
          'What you post belongs to you. By posting, you allow us to store it and show it to the audience you choose — only to run the service.',
          "Only post content you have the right to share (copyright, other people's photos).",
        ]],
        ['Not allowed', [
          'Illegal content; any sexual content involving minors (reported to law enforcement immediately).',
          'Harassment, threats, bullying, hate speech, incitement to violence.',
          "Sharing other people's private information or intimate images without consent.",
          "Spam, scams, fake accounts, malware, attempts to break into other people's accounts.",
          'Automated scraping of the service or disrupting how it works.',
        ]],
        ['Moderation', [
          'We may remove content that breaks these rules and restrict or suspend accounts.',
          'You can report rule-breaking from the menu of any post, comment or profile (🚩).',
          'If someone breaks the rules, block them and tell us: ' + contact,
        ]],
        ['The service', [
          'TokApp is provided "as is". We try to keep it running smoothly but cannot promise uninterrupted service or complete protection against data loss.',
          'To the extent permitted by law, we are not liable for indirect damages resulting from use of the service.',
          'We may change or discontinue parts of the service.',
        ]],
        ['Closing your account', ['You can delete your account at any time in Settings.']],
        ['Changes and governing law', ['We will notify you in the app when these terms change. These terms are governed by the laws of Georgia.']],
        ['Contact', [`${OPERATOR} · ${contact}`]],
      ],
    },
  },
};
