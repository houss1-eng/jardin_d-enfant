/* =========================================================
   Tefli — langue de l'application : français ou arabe (de droite à gauche)
   Traduits : menus, accueil et nouveaux écrans (Paramètres, Profs, Bus, Finance).
   Les anciens écrans restent en français. Clé = texte français, valeur = arabe.
   ========================================================= */
const AR = {
  // Espaces et menus
  'Administration': 'الإدارة', 'Parents': 'الأولياء', 'Profs': 'المعلّمون', 'Direction': 'المديرة', 'Chauffeur': 'السائق',
  'Espace Administration': 'فضاء الإدارة', 'Espace Parents': 'فضاء الأولياء', 'Espace Profs': 'فضاء المعلّمين',
  'Espace Direction': 'فضاء المديرة', 'Espace Chauffeur': 'فضاء السائق',
  'Tableau de bord': 'لوحة القيادة', 'Tableau de bord Direction': 'لوحة قيادة المديرة', 'Mes enfants': 'أطفالي',
  "Faire l'appel": 'تسجيل الحضور', 'Présences': 'الحضور', 'Cours du jour': 'دروس اليوم', 'Travail à la maison': 'العمل المنزلي',
  'Cantine': 'المطعم', 'Élèves': 'التلاميذ', 'Comptes parents': 'حسابات الأولياء', 'Classes': 'الأقسام',
  'Emplois du temps': 'جداول الأوقات', 'Emploi du temps': 'جدول الأوقات', 'Événements': 'الأحداث', 'Réclamations': 'المراسلات',
  'Déclarations': 'التصاريح', 'Absences': 'الغيابات', 'Notifications': 'الإشعارات', 'Mon profil': 'حسابي', 'Paramètres': 'الإعدادات',
  'Bus': 'الحافلة', 'Mes trajets': 'رحلاتي', 'Paiements': 'الدفوعات', 'Dépenses': 'المصاريف', 'Finance': 'المالية',
  'Accueil': 'الرئيسية', 'Appel': 'الحضور', 'Cours': 'الدروس', 'Travail': 'العمل', 'Notifs': 'إشعارات', 'Profil': 'حسابي',
  'Messages': 'رسائل', 'Emploi': 'الجدول', 'Plus': 'المزيد', 'Trajets': 'الرحلات', 'Caisse': 'الصندوق',
  'Changer d\'espace': 'تغيير الفضاء', 'Déconnexion': 'خروج', 'Langue': 'اللغة',
  // Accueil
  'Bienvenue dans votre espace': 'مرحبا بك في فضائك', "Absents aujourd'hui": 'الغائبون اليوم', 'Messages des parents en attente': 'رسائل الأولياء في الانتظار',
  "Repas à la cantine aujourd'hui": 'وجبات المطعم اليوم', "Aujourd'hui": 'اليوم', 'Prochains événements': 'الأحداث القادمة',
  'Mes classes': 'أقسامي', 'élève(s)': 'تلميذ', 'Aucune classe ne vous est encore affectée : demandez à l\'administration.': 'لم يُسند إليك أي قسم بعد: اتصل بالإدارة.',
  'Bus en route': 'حافلات في الطريق', 'Impayés': 'المتخلّدات', 'Revenus': 'المداخيل', 'Résultat': 'النتيجة',
  // Paramètres
  'Interfaces': 'الفضاءات', 'Modules': 'الوحدات', 'Enregistrer': 'حفظ', 'Annuler': 'إلغاء', 'Modifier': 'تعديل', 'Supprimer': 'حذف',
  'Administration + Parents': 'الإدارة + الأولياء', 'Administration + Parents + Profs': 'الإدارة + الأولياء + المعلّمون',
  'Administration + Parents + Profs + Direction': 'الإدارة + الأولياء + المعلّمون + المديرة',
  'Présence': 'الحضور', 'Disponible avec l\'espace Direction': 'متوفّر مع فضاء المديرة',
  'Ce qui n\'est pas choisi n\'apparaît nulle part : menu, accueil, notifications.': 'ما لم يتمّ اختياره لا يظهر في أي مكان: القائمة، الرئيسية، الإشعارات.',
  'Désactiver masque les données sans les supprimer.': 'التعطيل يُخفي المعطيات دون حذفها.',
  'Les comptes d\'une interface ou d\'un module retiré sont bloqués, pas supprimés.': 'حسابات الفضاء أو الوحدة المحذوفة تُجمَّد ولا تُحذف.',
  'Seul l\'administrateur principal peut modifier ces réglages.': 'المسؤول الرئيسي وحده يمكنه تعديل هذه الإعدادات.',
  // Profs
  'Ajouter un prof': 'إضافة معلّم', 'Nom': 'الاسم', 'Téléphone': 'الهاتف', 'Email': 'البريد الإلكتروني', 'Mot de passe': 'كلمة السرّ',
  'Ses classes': 'أقسامه', 'Identifiants à donner au prof': 'معرّفات الدخول للمعلّم', 'Aucun prof.': 'لا يوجد معلّم.',
  // Bus
  'Suivi en direct': 'المتابعة المباشرة', 'Véhicules': 'الحافلات', 'Chauffeurs': 'السائقون', 'Numéro': 'الرقم', 'Matricule': 'رقم التسجيل',
  'Capacité': 'السعة', 'places': 'مقعد', 'Matin': 'الصباح', 'Soir': 'المساء', 'Arrêts': 'المحطّات', 'Arrêt': 'المحطّة',
  'Enfants': 'الأطفال', 'Démarrer le trajet': 'انطلاق الرحلة', 'Reprendre le trajet': 'مواصلة الرحلة', 'Terminer le trajet': 'إنهاء الرحلة',
  'Monté': 'صعد', 'Descendu': 'نزل', 'Absent': 'غائب', 'Sans statut': 'دون حالة', 'Terminé': 'انتهت', 'En cours': 'جارية',
  "J'ai vérifié que le bus est vide": 'تأكّدت أنّ الحافلة فارغة', 'Marquez seulement quand le bus est arrêté.': 'سجّل فقط عندما تكون الحافلة متوقّفة.',
  'Position partagée avec l\'école et les parents': 'الموقع مُشارك مع الروضة والأولياء', 'Position non partagée': 'الموقع غير مُشارك',
  'Position non à jour': 'الموقع غير محيَّن', 'Dernière position': 'آخر موقع', 'Heure prévue': 'الساعة المتوقّعة',
  'Arrive dans environ': 'يصل بعد حوالي', 'min': 'دق', 'Mon enfant ne prend pas le bus aujourd\'hui': 'طفلي لن يركب الحافلة اليوم',
  'Il prend le bus finalement': 'سيركب الحافلة في النهاية', 'Me prévenir avant l\'arrivée': 'تنبيهي قبل الوصول',
  'Pas encore monté': 'لم يصعد بعد', 'Dans le bus': 'في الحافلة', 'Arrivée au jardin': 'الوصول إلى الروضة', 'Départ du jardin': 'الانطلاق من الروضة',
  'Historique': 'السجلّ', 'Correction': 'تصحيح', 'Motif': 'السبب', 'en attente d\'envoi': 'في انتظار الإرسال',
  'Aucun trajet aujourd\'hui.': 'لا توجد رحلة اليوم.', 'Votre enfant n\'est affecté à aucun bus.': 'طفلك غير مسجّل في أي حافلة.',
  'Retard': 'تأخير', 'Affecter les enfants': 'توزيع الأطفال', 'Nouveau trajet': 'رحلة جديدة',
  // Finance
  'Encaisser': 'استخلاص', 'Tarifs': 'التعريفات', 'Tarif mensuel': 'المعلوم الشهري', 'Remise': 'تخفيض', 'Supplément bus': 'إضافة الحافلة',
  'Mois': 'الشهر', 'Montant': 'المبلغ', 'Date': 'التاريخ', 'Mode': 'طريقة الدفع', 'Payé par': 'دفعه', 'Encaissé par': 'استخلصه',
  'Reste à payer': 'الباقي للدفع', 'Payé': 'مدفوع', 'Dû': 'مستحقّ', 'Annulé': 'ملغى', 'Bilan PDF': 'الحصيلة PDF', 'Bilan Excel': 'الحصيلة Excel',
  'Année': 'السنة', 'Toute l\'année': 'كامل السنة', 'Catégorie': 'الصنف', 'Bénéficiaire': 'المستفيد', 'Description': 'الوصف',
  'Mes paiements': 'دفوعاتي', 'Aucun paiement.': 'لا توجد دفوعات.', 'Tout est payé.': 'كلّ شيء مدفوع.'
};

let langue = (() => { try { return localStorage.getItem('tefli-langue') === 'ar' ? 'ar' : 'fr'; } catch (e) { return 'fr'; } })();
function t(fr) { return langue === 'ar' && AR[fr] ? AR[fr] : fr; }
function appliquerLangue() {
  document.documentElement.lang = langue;
  document.documentElement.dir = langue === 'ar' ? 'rtl' : 'ltr';
  const b = document.getElementById('btn-langue');
  if (b) { b.textContent = langue === 'ar' ? 'FR' : 'ع'; b.title = langue === 'ar' ? 'Français' : 'العربية'; }
}
function changerLangue() {
  langue = langue === 'ar' ? 'fr' : 'ar';
  try { langue === 'ar' ? localStorage.setItem('tefli-langue', 'ar') : localStorage.removeItem('tefli-langue'); } catch (e) { /* ignore */ }
  appliquerLangue();
  if (typeof user !== 'undefined' && user) { construireMenu(); rafraichir(); }
}
document.addEventListener('DOMContentLoaded', appliquerLangue);
