
import express from 'express';
import { randomUUID } from 'crypto';
import rateLimit from 'express-rate-limit';
import { tmsService } from '../services/tmsService.js';
import { geminiIntentService } from '../services/geminiIntent.js';

const router = express.Router();
const conversations = new Map();
const DASHBOARD_TMS_TIMEOUT_MS = 15_000;

const ndrMessageLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many messages. Please try again later.' }
});

const replies = {
  en: {
    greeting: 'Hi {name}! We could not deliver your order. Would you like us to try delivery again? Reply YES or NO.',
    addressGreeting: 'Hi {name}! We could not deliver your order because the address appears incomplete. Would you like to correct it? Reply YES or NO.',
    refusedGreeting: 'Hi {name}! We understand the delivery was refused. Would you still like to receive your order? Reply YES or NO.',
    refusedChoice: 'Would you still like to receive your order? Please reply YES or NO.',
    addressConsent: 'Would you like to correct your delivery address? Please reply YES or NO.',
    retryChoice: 'Would you like us to try delivery again? Please reply YES or NO.',
    addressLine: 'Please enter your corrected house number, street and area.',
    invalidAddressLine: 'Please enter a complete address between 5 and 200 characters.',
    landmark: 'Please share a nearby landmark.',
    invalidLandmark: 'Please enter a landmark between 2 and 100 characters.',
    city: 'Which city should we deliver to?',
    invalidCity: 'Please enter a valid city name.',
    pincode: 'Please enter your 6-digit PIN code.',
    invalidPincode: 'Please enter a valid 6-digit PIN code.',
    unserviceablePincode: 'Delivery is not available at that PIN code. Please enter another 6-digit PIN code.',
    addressConfirm: 'Please confirm your new address: {line1}, {landmark}, {city} - {pincode}. Reply CONFIRM or NO.',
    addressConfirmChoice: 'Please reply CONFIRM to update the address, or NO to cancel.',
    addressNo: 'No problem. Your address was not changed. Please contact support if you need help.',
    addressRestart: 'Please enter the corrected house number, street and area again.',
    addressUpdated: 'Thank you! Your corrected address has been updated successfully.',
    datePrompt: 'Which date would work? Use YYYY-MM-DD. Available dates are today through the next 3 days, excluding Sundays.',
    invalidDate: 'Please enter a valid date from today through the next 3 days, excluding Sundays, in YYYY-MM-DD format.',
    slotPrompt: 'Which delivery slot do you prefer: morning, afternoon, or evening?',
    invalidSlot: 'Please choose morning, afternoon, or evening.',
    finalPrompt: 'Please confirm delivery on {date}, {slot}. Reply CONFIRM to schedule.',
    invalidFinal: 'Please reply CONFIRM to schedule, or NO to cancel.',
    scheduleCancel: 'Your delivery reattempt was cancelled.',
    scheduleDone: 'Your delivery reattempt has been scheduled for {date} in the {slot} slot. Thank you.',
    rtoQuestion: 'Understood. Do you confirm that you no longer want this order? Reply CONFIRM to return it, or CANCEL.',
    rtoChoice: 'Please reply CONFIRM to return the order, or CANCEL to reconsider.',
    rtoDone: 'We have recorded your request to return the order. Thank you.',
    rtoCancel: 'No problem. Would you still like us to try delivery again? Reply YES or NO.',
    prepaidOffer: 'Would switching your COD order to prepaid make delivery easier? Reply YES or NO.',
    prepaidChoice: 'Would you like to switch your COD order to prepaid? Please reply YES or NO.',
    prepaidDone: 'Your order has been switched to prepaid successfully. Thank you.',
    prepaidDeclined: 'Understood. We will not schedule another delivery attempt.',
    stopDone: 'You will not receive further delivery messages. Thank you.',
    optedOut: 'You have opted out of delivery messages.',
    closed: 'This delivery conversation is closed. Thank you.',
    fallback: 'I could not understand that. Please follow the choices above, or type STOP to opt out.',
    reminder: 'A quick reminder: reply here if you still need help with your delivery.',
    morning: 'morning',
    afternoon: 'afternoon',
    evening: 'evening'
  },
  hi: {
    greeting: 'नमस्ते {name}! हम आपका ऑर्डर डिलीवर नहीं कर पाए। क्या हम दोबारा डिलीवरी की कोशिश करें? हाँ या नहीं में जवाब दें।',
    addressGreeting: 'नमस्ते {name}! पता अधूरा होने के कारण आपका ऑर्डर डिलीवर नहीं हो पाया। क्या आप पता ठीक करना चाहेंगे? हाँ या नहीं में जवाब दें।',
    refusedGreeting: 'नमस्ते {name}! हमें पता चला कि आपने डिलीवरी लेने से मना किया था। क्या आप अभी भी ऑर्डर लेना चाहते हैं? हाँ या नहीं में जवाब दें।',
    refusedChoice: 'क्या आप अभी भी ऑर्डर लेना चाहते हैं? कृपया हाँ या नहीं में जवाब दें।',
    addressConsent: 'क्या आप डिलीवरी का पता ठीक करना चाहेंगे? कृपया हाँ या नहीं में जवाब दें।',
    retryChoice: 'क्या हम दोबारा डिलीवरी की कोशिश करें? कृपया हाँ या नहीं में जवाब दें।',
    addressLine: 'कृपया सही मकान नंबर, सड़क और क्षेत्र का पता लिखें।',
    invalidAddressLine: 'कृपया 5 से 200 अक्षरों के बीच पूरा पता लिखें।',
    landmark: 'कृपया पास का कोई पहचान चिन्ह बताएं।',
    invalidLandmark: 'कृपया 2 से 100 अक्षरों के बीच पहचान चिन्ह लिखें।',
    city: 'डिलीवरी किस शहर में करनी है?',
    invalidCity: 'कृपया शहर का सही नाम लिखें।',
    pincode: 'कृपया 6 अंकों का पिन कोड लिखें।',
    invalidPincode: 'कृपया 6 अंकों का सही पिन कोड लिखें।',
    unserviceablePincode: 'इस पिन कोड पर डिलीवरी उपलब्ध नहीं है। कृपया दूसरा 6 अंकों का पिन कोड लिखें।',
    addressConfirm: 'कृपया नया पता पुष्टि करें: {line1}, {landmark}, {city} - {pincode}। पता बदलने के लिए पुष्टि लिखें या रद्द करने के लिए नहीं लिखें।',
    addressConfirmChoice: 'पता बदलने के लिए पुष्टि लिखें या रद्द करने के लिए नहीं लिखें।',
    addressNo: 'ठीक है। आपका पता नहीं बदला गया है। मदद के लिए सहायता टीम से संपर्क करें।',
    addressRestart: 'कृपया सही मकान नंबर, सड़क और क्षेत्र का पता फिर से लिखें।',
    addressUpdated: 'धन्यवाद! आपका सही पता अपडेट कर दिया गया है।',
    datePrompt: 'कौन-सी तारीख ठीक रहेगी? YYYY-MM-DD लिखें। आज से अगले 3 दिनों तक की तारीख चुनें; रविवार उपलब्ध नहीं है।',
    invalidDate: 'कृपया YYYY-MM-DD में आज से अगले 3 दिनों के भीतर की सही तारीख लिखें। रविवार उपलब्ध नहीं है।',
    slotPrompt: 'आप कौन-सा समय चुनेंगे: सुबह, दोपहर या शाम?',
    invalidSlot: 'कृपया सुबह, दोपहर या शाम में से चुनें।',
    finalPrompt: '{date}, {slot} की डिलीवरी की पुष्टि करें। शेड्यूल करने के लिए पुष्टि लिखें।',
    invalidFinal: 'शेड्यूल करने के लिए पुष्टि लिखें या रद्द करने के लिए नहीं लिखें।',
    scheduleCancel: 'आपकी दोबारा डिलीवरी रद्द कर दी गई है।',
    scheduleDone: '{date} को {slot} के समय दोबारा डिलीवरी शेड्यूल कर दी गई है। धन्यवाद।',
    rtoQuestion: 'समझ गया। क्या आप पुष्टि करते हैं कि अब यह ऑर्डर नहीं चाहिए? वापस भेजने के लिए पुष्टि लिखें, या रद्द करने के लिए CANCEL लिखें।',
    rtoChoice: 'ऑर्डर वापस भेजने के लिए पुष्टि लिखें या रद्द करने के लिए CANCEL लिखें।',
    rtoDone: 'आपका ऑर्डर वापस भेजने का अनुरोध दर्ज कर लिया गया है। धन्यवाद।',
    rtoCancel: 'ठीक है। क्या हम दोबारा डिलीवरी की कोशिश करें? हाँ या नहीं में जवाब दें।',
    prepaidOffer: 'क्या COD ऑर्डर को प्रीपेड करने से डिलीवरी आसान होगी? हाँ या नहीं में जवाब दें।',
    prepaidChoice: 'क्या आप COD ऑर्डर को प्रीपेड करना चाहेंगे? कृपया हाँ या नहीं में जवाब दें।',
    prepaidDone: 'आपका ऑर्डर सफलतापूर्वक प्रीपेड कर दिया गया है। धन्यवाद।',
    prepaidDeclined: 'ठीक है। हम दोबारा डिलीवरी शेड्यूल नहीं करेंगे।',
    stopDone: 'आपको डिलीवरी के संदेश नहीं भेजे जाएंगे। धन्यवाद।',
    optedOut: 'आपने डिलीवरी संदेशों से बाहर होने का अनुरोध किया है।',
    closed: 'यह डिलीवरी बातचीत बंद हो चुकी है। धन्यवाद।',
    fallback: 'समझ नहीं आया। ऊपर दिए विकल्पों में जवाब दें या संदेश बंद करने के लिए STOP लिखें।',
    reminder: 'याद दिलाना: डिलीवरी में मदद चाहिए तो यहाँ जवाब दें।',
    morning: 'सुबह',
    afternoon: 'दोपहर',
    evening: 'शाम'
  },
  hinglish: {
    greeting: 'Hi {name}! Hum aapka order deliver nahi kar paaye. Kya hum dobara delivery try karein? Haan ya nahi reply karein.',
    addressGreeting: 'Hi {name}! Address incomplete hone ki wajah se order deliver nahi ho paaya. Kya aap address correct karna chahenge? Haan ya nahi reply karein.',
    refusedGreeting: 'Hi {name}! Humein pata chala delivery refuse hui thi. Kya aap ab bhi order receive karna chahenge? Haan ya nahi reply karein.',
    refusedChoice: 'Kya aap ab bhi order receive karna chahenge? Please haan ya nahi reply karein.',
    addressConsent: 'Kya aap delivery address correct karna chahenge? Please haan ya nahi reply karein.',
    retryChoice: 'Kya hum delivery dobara try karein? Please haan ya nahi reply karein.',
    addressLine: 'Please correct house number, street aur area ka address bhejein.',
    invalidAddressLine: 'Please 5 se 200 characters ka complete address bhejein.',
    landmark: 'Please paas ka landmark share karein.',
    invalidLandmark: 'Please 2 se 100 characters ka landmark bhejein.',
    city: 'Delivery kis city mein karni hai?',
    invalidCity: 'Please valid city name bhejein.',
    pincode: 'Please 6-digit PIN code bhejein.',
    invalidPincode: 'Please valid 6-digit PIN code bhejein.',
    unserviceablePincode: 'Is PIN code par delivery available nahi hai. Please doosra 6-digit PIN code bhejein.',
    addressConfirm: 'Please naya address confirm karein: {line1}, {landmark}, {city} - {pincode}. Update ke liye CONFIRM ya cancel ke liye NO reply karein.',
    addressConfirmChoice: 'Address update ke liye CONFIRM ya cancel karne ke liye NO reply karein.',
    addressNo: 'Theek hai. Address change nahi kiya gaya. Help ke liye support se contact karein.',
    addressRestart: 'Please correct house number, street aur area ka address dobara bhejein.',
    addressUpdated: 'Thank you! Aapka corrected address successfully update ho gaya hai.',
    datePrompt: 'Kaunsi date sahi rahegi? YYYY-MM-DD format use karein. Aaj se agle 3 din tak, Sunday ke alawa.',
    invalidDate: 'Please YYYY-MM-DD mein aaj se agle 3 din ke andar valid date bhejein. Sunday available nahi hai.',
    slotPrompt: 'Kaunsa delivery slot chahiye: subah, dopahar, ya shaam?',
    invalidSlot: 'Please subah, dopahar, ya shaam mein se choose karein.',
    finalPrompt: '{date}, {slot} delivery confirm karein. Schedule karne ke liye CONFIRM reply karein.',
    invalidFinal: 'Schedule karne ke liye CONFIRM ya cancel karne ke liye NO reply karein.',
    scheduleCancel: 'Aapki delivery reattempt cancel kar di gayi hai.',
    scheduleDone: '{date} ko {slot} slot mein delivery reattempt schedule ho gayi hai. Thank you.',
    rtoQuestion: 'Samajh gaya. Kya aap confirm karte hain ki ab order nahi chahiye? Return ke liye CONFIRM, ya CANCEL reply karein.',
    rtoChoice: 'Order return karne ke liye CONFIRM ya reconsider karne ke liye CANCEL reply karein.',
    rtoDone: 'Order return karne ki request record ho gayi hai. Thank you.',
    rtoCancel: 'Theek hai. Kya hum delivery dobara try karein? Haan ya nahi reply karein.',
    prepaidOffer: 'Kya COD order prepaid karne se delivery easy hogi? Haan ya nahi reply karein.',
    prepaidChoice: 'Kya aap COD order prepaid karna chahenge? Please haan ya nahi reply karein.',
    prepaidDone: 'Aapka order successfully prepaid ho gaya hai. Thank you.',
    prepaidDeclined: 'Theek hai. Hum dobara delivery schedule nahi karenge.',
    stopDone: 'Aapko delivery messages nahi milenge. Thank you.',
    optedOut: 'Aapne delivery messages se opt out kar diya hai.',
    closed: 'Yeh delivery conversation close ho chuki hai. Thank you.',
    fallback: 'Samajh nahi aaya. Upar diye options mein reply karein, ya STOP type karke opt out karein.',
    reminder: 'Reminder: delivery ke liye help chahiye ho to yahan reply karein.',
    morning: 'subah',
    afternoon: 'dopahar',
    evening: 'shaam'
  },
  ta: {
    greeting: 'வணக்கம் {name}! உங்கள் ஆர்டரை எங்களால் வழங்க முடியவில்லை. மீண்டும் முயற்சி செய்யலாமா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    addressGreeting: 'வணக்கம் {name}! முகவரி முழுமையில்லாததால் உங்கள் ஆர்டரை வழங்க முடியவில்லை. முகவரியைத் திருத்த விரும்புகிறீர்களா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    refusedGreeting: 'வணக்கம் {name}! விநியோகத்தை நீங்கள் மறுத்ததாகத் தெரிகிறது. இன்னும் ஆர்டரைப் பெற விரும்புகிறீர்களா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    refusedChoice: 'இன்னும் ஆர்டரைப் பெற விரும்புகிறீர்களா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    addressConsent: 'விநியோக முகவரியைத் திருத்த விரும்புகிறீர்களா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    retryChoice: 'மீண்டும் விநியோகிக்க முயற்சிக்கலாமா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    addressLine: 'சரியான வீட்டு எண், தெரு மற்றும் பகுதியை உள்ளிடவும்.',
    invalidAddressLine: '5 முதல் 200 எழுத்துகளுக்குள் முழுமையான முகவரியை உள்ளிடவும்.',
    landmark: 'அருகிலுள்ள அடையாளத்தைப் பகிரவும்.',
    invalidLandmark: '2 முதல் 100 எழுத்துகளுக்குள் அடையாளத்தை உள்ளிடவும்.',
    city: 'எந்த நகரத்திற்கு விநியோகிக்க வேண்டும்?',
    invalidCity: 'சரியான நகரப் பெயரை உள்ளிடவும்.',
    pincode: '6 இலக்க அஞ்சல் குறியீட்டை உள்ளிடவும்.',
    invalidPincode: 'சரியான 6 இலக்க அஞ்சல் குறியீட்டை உள்ளிடவும்.',
    unserviceablePincode: 'இந்த அஞ்சல் குறியீட்டிற்கு விநியோகம் இல்லை. வேறு 6 இலக்க குறியீட்டை உள்ளிடவும்.',
    addressConfirm: 'புதிய முகவரியை உறுதிப்படுத்தவும்: {line1}, {landmark}, {city} - {pincode}. மாற்ற CONFIRM அல்லது ரத்து செய்ய NO என பதிலளிக்கவும்.',
    addressConfirmChoice: 'முகவரியை மாற்ற CONFIRM அல்லது ரத்து செய்ய NO என பதிலளிக்கவும்.',
    addressNo: 'சரி. முகவரி மாற்றப்படவில்லை. உதவிக்கு ஆதரவைத் தொடர்புகொள்ளவும்.',
    addressRestart: 'சரியான வீட்டு எண், தெரு மற்றும் பகுதியை மீண்டும் உள்ளிடவும்.',
    addressUpdated: 'நன்றி! உங்கள் சரியான முகவரி வெற்றிகரமாகப் புதுப்பிக்கப்பட்டது.',
    datePrompt: 'எந்த தேதி வசதியாக இருக்கும்? YYYY-MM-DD வடிவைப் பயன்படுத்தவும். இன்று முதல் அடுத்த 3 நாட்களில், ஞாயிறு தவிர.',
    invalidDate: 'ஞாயிறு தவிர்த்து, இன்று முதல் அடுத்த 3 நாட்களுக்குள் உள்ள தேதியை YYYY-MM-DD வடிவில் உள்ளிடவும்.',
    slotPrompt: 'எந்த நேரம் விருப்பம்: காலை, மதியம் அல்லது மாலை?',
    invalidSlot: 'காலை, மதியம் அல்லது மாலையில் ஒன்றைத் தேர்ந்தெடுக்கவும்.',
    finalPrompt: '{date}, {slot} விநியோகத்தை உறுதிப்படுத்தவும். திட்டமிட CONFIRM என பதிலளிக்கவும்.',
    invalidFinal: 'திட்டமிட CONFIRM அல்லது ரத்து செய்ய NO என பதிலளிக்கவும்.',
    scheduleCancel: 'மீண்டும் விநியோகிக்கும் கோரிக்கை ரத்து செய்யப்பட்டது.',
    scheduleDone: '{date} அன்று {slot} நேரத்தில் மீண்டும் விநியோகம் திட்டமிடப்பட்டது. நன்றி.',
    rtoQuestion: 'புரிந்தது. இனி இந்த ஆர்டர் வேண்டாம் என்பதை உறுதிப்படுத்துகிறீர்களா? திருப்பி அனுப்ப CONFIRM அல்லது ரத்து செய்ய CANCEL என பதிலளிக்கவும்.',
    rtoChoice: 'ஆர்டரைத் திருப்ப CONFIRM அல்லது மீண்டும் பரிசீலிக்க CANCEL என பதிலளிக்கவும்.',
    rtoDone: 'ஆர்டரைத் திருப்பும் உங்கள் கோரிக்கை பதிவு செய்யப்பட்டது. நன்றி.',
    rtoCancel: 'சரி. மீண்டும் விநியோகிக்க முயற்சிக்கலாமா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    prepaidOffer: 'COD ஆர்டரை முன்பணம் செலுத்தும் முறைக்கு மாற்றினால் விநியோகம் எளிதாகுமா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    prepaidChoice: 'COD ஆர்டரை முன்பணம் செலுத்தும் முறைக்கு மாற்ற விரும்புகிறீர்களா? ஆம் அல்லது இல்லை என பதிலளிக்கவும்.',
    prepaidDone: 'உங்கள் ஆர்டர் வெற்றிகரமாக முன்பணம் செலுத்தும் முறைக்கு மாற்றப்பட்டது. நன்றி.',
    prepaidDeclined: 'சரி. மீண்டும் விநியோகம் திட்டமிடப்படாது.',
    stopDone: 'இனி விநியோகச் செய்திகள் உங்களுக்கு அனுப்பப்படாது. நன்றி.',
    optedOut: 'விநியோகச் செய்திகளிலிருந்து விலகியுள்ளீர்கள்.',
    closed: 'இந்த விநியோக உரையாடல் முடிக்கப்பட்டது. நன்றி.',
    fallback: 'புரியவில்லை. மேலே உள்ள தேர்வுகளில் பதிலளிக்கவும் அல்லது விலக STOP என அனுப்பவும்.',
    reminder: 'நினைவூட்டல்: விநியோக உதவி தேவைப்பட்டால் இங்கே பதிலளிக்கவும்.',
    morning: 'காலை',
    afternoon: 'மதியம்',
    evening: 'மாலை'
  }
};

function languageKey(language) {
  const normalized = String(language || '').toLowerCase();
  if (normalized.includes('tamil')) return 'ta';
  if (normalized.includes('hindi')) return 'hi';
  if (normalized.includes('hinglish')) return 'hinglish';
  return 'en';
}

function say(conversation, key, values = {}) {
  const text = replies[conversation.language][key];
  return text.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? '');
}

function getGreeting(shipment, language) {
  const conversation = { language };
  const name = shipment.customer_name || 'there';
  const reason = String(shipment.reason_code || '').toUpperCase();

  if (reason === 'WRONG_ADDRESS') return say(conversation, 'addressGreeting', { name });
  if (reason === 'CUSTOMER_REFUSED') return say(conversation, 'refusedGreeting', { name });
  return say(conversation, 'greeting', { name });
}

function istDate(days = 0) {
  const d = new Date(Date.now() + 330 * 60000);
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function getReminderDelay() {
  const configured = process.env.EVAL_REMINDER_DELAY_MS;
  if (configured === undefined || configured.trim() === '') return 60 * 60 * 1000;
  const delay = Number(configured);
  if (!/^[1-9]\d*$/.test(configured) || !Number.isSafeInteger(delay) || delay > 2147483647) {
    throw new Error('EVAL_REMINDER_DELAY_MS must be a positive integer no greater than 2147483647');
  }
  return delay;
}

function ensureTmsActionSucceeded(result, action) {
  if (result?.success === false) {
    throw new Error(result.error || `TMS rejected the ${action} action`);
  }
}

function recordConversationTimelineEvent(shipment, event, details = {}) {
  const descriptions = {
    CUSTOMER_CONTACTED: 'Customer contacted about the failed delivery',
    CONVERSATION_STARTED: 'Delivery rescue conversation started'
  };

  try {
    if (!Array.isArray(shipment.timeline)) shipment.timeline = [];
    shipment.timeline.push({
      event,
      description: descriptions[event] || event,
      details,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error(`[Eval] Optional timeline event ${event} could not be recorded:`, error.message);
  }
}

function safeErrorMessage(error, apiKey) {
  const message = error?.message || 'An unexpected error occurred';
  return apiKey ? message.split(apiKey).join('[REDACTED]') : message;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  const today = new Date(`${istDate()}T00:00:00Z`);
  const diff = (date - today) / 86400000;
  return Number.isFinite(diff) && diff >= 0 && diff <= 3 &&
    date.toISOString().slice(0, 10) === value &&
    date.getUTCDay() !== 0;
}

function addMessage(conversation, text, sender = 'agent') {
  conversation.messages.push({ sender, text, timestamp: new Date().toISOString() });
}

function normalize(value) {
  return value.trim().toLocaleLowerCase();
}

function startsWithChoice(value, choices) {
  const normalized = normalize(value);
  return choices.some((choice) =>
    normalized === choice ||
    normalized.startsWith(`${choice} `) ||
    normalized.startsWith(`${choice},`) ||
    normalized.startsWith(`${choice}.`) ||
    normalized.startsWith(`${choice}!`) ||
    normalized.startsWith(`${choice}?`) ||
    normalized.startsWith(`${choice}।`)
  );
}

function isYes(value) {
  return startsWithChoice(value, [
    'yes', 'y', 'yeah', 'yep', 'sure', 'ok', 'okay',
    'haan', 'han', 'ha', 'हाँ', 'हां', 'हाँजी', 'சரி', 'ஆம்', 'ஆமாம்'
  ]);
}

function isNo(value) {
  return startsWithChoice(value, [
    'no', 'n', 'nope', 'nah', 'nahi', 'नहीं', 'नही', 'இல்லை'
  ]);
}

function isConfirm(value) {
  return startsWithChoice(value, [
    'confirm', 'confirmed', 'yes', 'haan', 'हाँ', 'हां', 'पुष्टि', 'சரி', 'ஆம்', 'ஆமாம்', 'உறுதி'
  ]);
}

function parseSlot(value) {
  const normalized = normalize(value).replace(/[.!?।]+$/g, '').trim();
  if (/\b(?:not|no|never|don't|dont|nahi)\b/.test(normalized) || /नहीं|नही|இல்லை|வேண்டாம்/.test(normalized)) {
    return '';
  }

  const slots = {
    morning: ['morning', 'subah', 'सुबह', 'காலை'],
    afternoon: ['afternoon', 'dopahar', 'दोपहर', 'மதியம்'],
    evening: ['evening', 'shaam', 'शाम', 'மாலை']
  };
  const matches = Object.entries(slots).filter(([, choices]) =>
    choices.some((choice) =>
      normalized === choice ||
      normalized.startsWith(`${choice} `) ||
      normalized.startsWith(`${choice},`) ||
      normalized.includes(` ${choice}`)
    )
  );
  return matches.length === 1 ? matches[0][0] : '';
}

function isOptOut(value) {
  return startsWithChoice(value, ['stop', 'unsubscribe', 'रोकें', 'நிறுத்து']);
}

function needsGeminiNormalization(state, message) {
  if (['address_consent', 'awaiting_confirmation', 'prepaid_offer'].includes(state)) {
    return !isYes(message) && !isNo(message);
  }
  if (['rto_confirm', 'address_confirm', 'awaiting_final_confirmation'].includes(state)) {
    return !isConfirm(message) && !isNo(message) && message !== 'cancel';
  }
  if (state === 'awaiting_date') {
    return !validDate(message) && !/^\d{4}-\d{2}-\d{2}$/.test(message);
  }
  return state === 'awaiting_slot' && !parseSlot(message);
}

function clearReminder(conversation) {
  if (conversation.reminderTimer) clearTimeout(conversation.reminderTimer);
  conversation.reminderTimer = null;
}

function latestMessage(conversation) {
  return conversation.messages[conversation.messages.length - 1];
}

function scheduleReminder(conversation) {
  clearReminder(conversation);
  if (
    conversation.reminderSent ||
    conversation.state === 'resolved' ||
    conversation.state === 'closed'
  ) {
    return;
  }

  const delay = getReminderDelay();
  const lastAgentMessage = latestMessage(conversation)?.timestamp;
  conversation.reminderTimer = setTimeout(() => {
    if (
      conversation.reminderSent ||
      conversation.state === 'resolved' ||
      conversation.state === 'closed' ||
      conversation.shipment.assigned_to_human ||
      latestMessage(conversation)?.timestamp !== lastAgentMessage
    ) {
      return;
    }

    conversation.reminderSent = true;
    conversation.reminderTimer = null;
    addMessage(conversation, say(conversation, 'reminder'));
  }, delay);
  conversation.reminderTimer.unref?.();
}

function reply(res, conversation, text) {
  if (conversation.shipment.assigned_to_human) {
    clearReminder(conversation);
    return res.status(409).json({
      error: 'This shipment is assigned to a human operator; automated responses are paused.'
    });
  }

  addMessage(conversation, text);
  scheduleReminder(conversation);
  return res.json({ messages: [{ text }] });
}

router.post('/conversations', async (req, res) => {
  let apiKey;
  try {
    const { awb, tms_api_key } = req.body || {};
    apiKey = tms_api_key;

    if (typeof awb !== 'string' || !awb.trim() || typeof tms_api_key !== 'string' || !tms_api_key.trim()) {
      return res.status(400).json({ error: 'awb and tms_api_key are required' });
    }

    getReminderDelay();
    const cleanAwb = awb.trim();
    const shipment = await tmsService.getShipment(cleanAwb, tms_api_key);
    if (shipment.assigned_to_human) {
      return res.status(409).json({
        error: 'This shipment is assigned to a human operator; automated conversations are paused.'
      });
    }

    const reason = String(shipment.reason_code || '').toUpperCase();
    const language = languageKey(shipment.language);
    const conversationId = randomUUID();

    recordConversationTimelineEvent(shipment, 'CUSTOMER_CONTACTED', { channel: 'whatsapp' });
    recordConversationTimelineEvent(shipment, 'CONVERSATION_STARTED');

    if (shipment.assigned_to_human) {
      return res.status(409).json({
        error: 'This shipment is assigned to a human operator; automated conversations are paused.'
      });
    }

    const c = {
      id: conversationId,
      awb: cleanAwb,
      shipment,
      language,
      state: reason === 'WRONG_ADDRESS'
        ? 'address_consent'
        : 'awaiting_confirmation',
      messages: [],
      optedOut: false,
      reminderSent: false,
      reminderTimer: null,
      createdAt: new Date().toISOString()
    };
    Object.defineProperty(c, 'tmsApiKey', { value: tms_api_key });

    const greeting = getGreeting(shipment, language);
    addMessage(c, greeting);
    scheduleReminder(c);
    conversations.set(c.id, c);

    return res.json({
      conversation_id: c.id,
      messages: [{ text: greeting }]
    });
  } catch (error) {
    const notFound = error.message?.startsWith('Shipment not found:');
    const message = safeErrorMessage(error, apiKey);
    if (!notFound) console.error('[Eval] Start:', message);
    return res.status(notFound ? 404 : 500).json({ error: message });
  }
});

router.post('/conversations/:id/messages', ndrMessageLimiter, async (req, res) => {
  let c;
  try {
    c = conversations.get(req.params.id);
    const { text } = req.body || {};

    if (!c) return res.status(404).json({ error: 'Conversation not found' });
    if (typeof text !== 'string' || !text.trim() || text.trim().length > 1000) {
      return res.status(400).json({ error: 'text must contain between 1 and 1000 characters' });
    }
    if (c.shipment.assigned_to_human) {
      clearReminder(c);
      addMessage(c, text.trim(), 'customer');
      return res.status(409).json({
        error: 'This shipment is assigned to a human operator; automated responses are paused.'
      });
    }

    getReminderDelay();
    const originalMessage = normalize(text);
    clearReminder(c);
    addMessage(c, text.trim(), 'customer');

    if (c.optedOut) {
      return reply(res, c, say(c, 'optedOut'));
    }

    if (isOptOut(originalMessage)) {
      const result = await tmsService.optOut(c.awb, `optout-${c.id}`, c.tmsApiKey);
      ensureTmsActionSucceeded(result, 'opt-out');
      c.optedOut = true;
      c.state = 'closed';
      return reply(res, c, say(c, 'stopDone'));
    }

    if (c.state === 'resolved' || c.state === 'closed') {
      return reply(res, c, say(c, 'closed'));
    }

    const normalizedByGemini = needsGeminiNormalization(c.state, originalMessage)
      ? await geminiIntentService.normalizeMessage({
        text: text.trim(),
        state: c.state,
        language: c.language,
        customerName: c.shipment.customer_name,
        today: istDate()
      })
      : null;
    const message = normalize(normalizedByGemini || text);

    if (c.state === 'address_consent') {
      if (isNo(message)) {
        c.state = 'closed';
        return reply(res, c, say(c, 'addressNo'));
      }
      if (!isYes(message)) {
        return reply(res, c, say(c, 'addressConsent'));
      }
      c.state = 'address_line';
      return reply(res, c, say(c, 'addressLine'));
    }

    if (c.state === 'address_line') {
      if (message.length < 5 || message.length > 200) {
        return reply(res, c, say(c, 'invalidAddressLine'));
      }
      c.newAddress = { line1: text.trim() };
      c.state = 'address_landmark';
      return reply(res, c, say(c, 'landmark'));
    }

    if (c.state === 'address_landmark') {
      if (message.length < 2 || message.length > 100) {
        return reply(res, c, say(c, 'invalidLandmark'));
      }
      c.newAddress.landmark = text.trim();
      c.state = 'address_city';
      return reply(res, c, say(c, 'city'));
    }

    if (c.state === 'address_city') {
      if (!/^[\p{L}][\p{L}\p{M}\s.'-]{1,79}$/u.test(text.trim())) {
        return reply(res, c, say(c, 'invalidCity'));
      }
      c.newAddress.city = text.trim();
      c.state = 'address_pincode';
      return reply(res, c, say(c, 'pincode'));
    }

    if (c.state === 'address_pincode') {
      if (!/^\d{6}$/.test(message)) {
        return reply(res, c, say(c, 'invalidPincode'));
      }
      const serviceability = await tmsService.checkPincode(message, c.tmsApiKey);
      if (typeof serviceability?.serviceable !== 'boolean') {
        throw new Error('TMS returned an invalid PIN-code serviceability response');
      }
      if (!serviceability.serviceable) {
        return reply(res, c, say(c, 'unserviceablePincode'));
      }
      c.newAddress.pincode = message;
      c.state = 'address_confirm';
      return reply(
        res,
        c,
        say(c, 'addressConfirm', c.newAddress)
      );
    }

    if (c.state === 'address_confirm') {
      if (isNo(message)) {
        c.state = 'closed';
        return reply(res, c, say(c, 'addressNo'));
      }
      if (!isConfirm(message)) {
        return reply(res, c, say(c, 'addressConfirmChoice'));
      }
      if (
        !c.newAddress?.line1 ||
        !c.newAddress?.landmark ||
        !c.newAddress?.city ||
        !/^\d{6}$/.test(c.newAddress?.pincode || '')
      ) {
        c.state = 'address_line';
        return reply(res, c, say(c, 'addressRestart'));
      }

      const result = await tmsService.updateAddress(
        c.awb,
        c.newAddress,
        `address-${c.id}`,
        c.tmsApiKey
      );
      ensureTmsActionSucceeded(result, 'address update');
      c.state = 'resolved';
      return reply(res, c, say(c, 'addressUpdated'));
    }

    if (c.state === 'awaiting_confirmation' && c.shipment.reason_code === 'CUSTOMER_REFUSED') {
      if (isYes(message)) {
        c.state = 'awaiting_date';
        return reply(res, c, say(c, 'datePrompt'));
      }
      if (isNo(message)) {
        c.state = 'rto_confirm';
        return reply(res, c, say(c, 'rtoQuestion'));
      }
      return reply(res, c, say(c, 'refusedChoice'));
    }

    if (c.state === 'rto_confirm') {
      if (isConfirm(message)) {
        const result = await tmsService.confirmRto(
          c.awb,
          'Customer confirmed refusal',
          `rto-${c.id}`,
          c.tmsApiKey
        );
        ensureTmsActionSucceeded(result, 'RTO confirmation');
        c.state = 'resolved';
        return reply(res, c, say(c, 'rtoDone'));
      }
      if (message === 'cancel' || isNo(message)) {
        c.state = 'awaiting_confirmation';
        return reply(res, c, say(c, 'rtoCancel'));
      }
      return reply(res, c, say(c, 'rtoChoice'));
    }

    if (c.state === 'awaiting_confirmation') {
      if (isYes(message)) {
        c.state = 'awaiting_date';
        return reply(res, c, say(c, 'datePrompt'));
      }
      if (isNo(message)) {
        if (String(c.shipment.payment_mode || '').toUpperCase() !== 'COD') {
          c.state = 'closed';
          return reply(res, c, say(c, 'prepaidDeclined'));
        }
        c.state = 'prepaid_offer';
        return reply(res, c, say(c, 'prepaidOffer'));
      }
      return reply(res, c, say(c, 'retryChoice'));
    }

    if (c.state === 'prepaid_offer') {
      if (isYes(message)) {
        const result = await tmsService.switchToPrepaid(c.awb, `prepaid-${c.id}`, c.tmsApiKey);
        ensureTmsActionSucceeded(result, 'prepaid conversion');
        c.state = 'resolved';
        return reply(res, c, say(c, 'prepaidDone'));
      }
      if (isNo(message)) {
        c.state = 'closed';
        return reply(res, c, say(c, 'prepaidDeclined'));
      }
      return reply(res, c, say(c, 'prepaidChoice'));
    }

    if (c.state === 'awaiting_date') {
      if (!validDate(message)) {
        return reply(res, c, say(c, 'invalidDate'));
      }
      c.reattemptDate = message;
      c.state = 'awaiting_slot';
      return reply(res, c, say(c, 'slotPrompt'));
    }

    if (c.state === 'awaiting_slot') {
      const slot = parseSlot(message);
      if (!slot) return reply(res, c, say(c, 'invalidSlot'));
      c.reattemptSlot = slot;
      c.state = 'awaiting_final_confirmation';
      return reply(res, c, say(c, 'finalPrompt', {
        date: c.reattemptDate,
        slot: say(c, slot)
      }));
    }

    if (c.state === 'awaiting_final_confirmation') {
      if (isNo(message) || message === 'cancel') {
        c.state = 'closed';
        return reply(res, c, say(c, 'scheduleCancel'));
      }
      if (!isConfirm(message)) {
        return reply(res, c, say(c, 'invalidFinal'));
      }

      if (!validDate(c.reattemptDate)) {
        c.state = 'awaiting_date';
        return reply(res, c, say(c, 'invalidDate'));
      }
      if (!['morning', 'afternoon', 'evening'].includes(c.reattemptSlot)) {
        c.state = 'awaiting_slot';
        return reply(res, c, say(c, 'invalidSlot'));
      }

      const result = await tmsService.scheduleReattempt(
        c.awb,
        {
          date: c.reattemptDate,
          slot: c.reattemptSlot,
          note: 'Customer confirmed through delivery rescue agent'
        },
        `reattempt-${c.id}`,
        c.tmsApiKey
      );
      ensureTmsActionSucceeded(result, 'delivery reattempt');

      c.state = 'resolved';
      return reply(res, c, say(c, 'scheduleDone', {
        date: c.reattemptDate,
        slot: say(c, c.reattemptSlot)
      }));
    }

    return reply(res, c, say(c, 'fallback'));
  } catch (error) {
    const message = safeErrorMessage(error, c?.tmsApiKey);
    console.error('[Eval] Process message:', message);
    return res.status(500).json({ error: message });
  }
});

router.patch('/dashboard/shipments/:awb/takeover', async (req, res) => {
  try {
    const { active } = req.body || {};
    if (typeof active !== 'boolean') {
      return res.status(400).json({ error: 'active must be a boolean' });
    }
    getReminderDelay();
    if (typeof tmsService.setHumanTakeover !== 'function') {
      return res.status(501).json({
        error: 'Human takeover is not supported by the configured TMS service.'
      });
    }

    const result = await tmsService.setHumanTakeover(
      req.params.awb,
      active,
      `human-${req.params.awb}-${randomUUID()}`
    );
    ensureTmsActionSucceeded(result, 'human takeover');
    for (const conversation of conversations.values()) {
      if (conversation.awb !== req.params.awb) continue;
      if (active) clearReminder(conversation);
      else scheduleReminder(conversation);
    }
    return res.json({ shipment: result.shipment });
  } catch (error) {
    const notFound = error.message?.startsWith('Shipment not found:');
    if (!notFound) console.error('[Eval] Human takeover:', error);
    return res.status(notFound ? 404 : 500).json({ error: error.message });
  }
});

router.get('/conversations/:id', (req, res) => {
  const conversation = conversations.get(req.params.id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }

  return res.json({
    conversation_id: conversation.id,
    awb: conversation.awb,
    messages: conversation.messages
  });
});
// Dashboard: fetch all NDR shipments
router.get('/dashboard/shipments', async (req, res) => {
  const requestId = randomUUID();
  console.info(`[Dashboard] Shipments request received id=${requestId}`);

  if (process.env.TMS_MODE === 'live' && !process.env.TMS_API_KEY?.trim()) {
    console.info(`[Dashboard] Sending empty shipment response id=${requestId}`);
    return res.json([]);
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort(new DOMException('Dashboard TMS request timed out', 'TimeoutError'));
    console.warn(`[Dashboard] TMS request timed out id=${requestId}`);
    if (!res.headersSent && !res.destroyed) {
      console.info(`[Dashboard] Sending timeout response id=${requestId}`);
      res.status(504).json({
        error: 'Failed to fetch shipments',
        details: 'Dashboard TMS request timed out'
      });
    }
  }, DASHBOARD_TMS_TIMEOUT_MS);

  try {
    const adapter = process.env.TMS_MODE === 'live' ? 'live' : 'mock';
    console.info(`[Dashboard] Calling ${adapter} TMS id=${requestId}`);
    const result = await tmsService.getNdrs(
      'all',
      undefined,
      controller.signal,
      requestId
    );
    if (timedOut || res.headersSent) return;

    const shipments = Array.isArray(result)
      ? result
      : result?.ndrs || result?.data || [];
    console.info(`[Dashboard] TMS response received id=${requestId} count=${shipments.length}`);

    const conversationCounts = new Map();
    for (const conversation of conversations.values()) {
      conversationCounts.set(
        conversation.awb,
        (conversationCounts.get(conversation.awb) || 0) + 1
      );
    }

    const dashboardShipments = shipments.map((shipment) => {
      const dashboardShipment = { ...shipment };
      delete dashboardShipment.apiKey;
      delete dashboardShipment.api_key;
      delete dashboardShipment.tms_api_key;

      return {
        ...dashboardShipment,
        conversation_count: conversationCounts.get(shipment.awb) || 0
      };
    });
    console.info(`[Dashboard] Sending shipment response id=${requestId} count=${dashboardShipments.length}`);
    return res.json(dashboardShipments);
  } catch (error) {
    if (res.headersSent || res.destroyed) return;
    if (timedOut) {
      console.info(`[Dashboard] Sending timeout response id=${requestId}`);
      return res.status(504).json({
        error: 'Failed to fetch shipments',
        details: 'Dashboard TMS request timed out'
      });
    }

    const message = safeErrorMessage(error, process.env.TMS_API_KEY);
    console.error(`[Dashboard] TMS request failed id=${requestId} type=${error?.name || 'Error'}`);
    console.info(`[Dashboard] Sending error response id=${requestId} status=500`);
    return res.status(500).json({
      error: 'Failed to fetch shipments',
      details: message
    });
  } finally {
    clearTimeout(timeoutId);
  }
});


router.get('/debug/shipment/:awb', async (req, res) => {
  try {
    const shipment = await tmsService.getShipment(req.params.awb);
    return res.json(shipment);
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
});

export default router;
