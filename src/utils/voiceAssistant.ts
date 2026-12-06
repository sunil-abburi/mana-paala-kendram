import {
  DailyOverride,
  DeliveryLog,
  Language,
  PaymentRecord,
  Subscription,
  UserRole,
  VendorProfile,
  VoiceAssistantReply,
} from '../types';
import {
  addDays,
  canModifyForDate,
  computeMonthlyBill,
  computeMorningDemand,
  isDiscoveryUnlockedForPincode,
  parseSafeVoiceLitres,
  toDateStr,
} from './rules';

interface VoiceContext {
  query: string;
  lang: Language;
  role: UserRole;
  pincode: string;
  customerSub?: Subscription;
  vendorSubs: Subscription[];
  vendors: VendorProfile[];
  overrides: DailyOverride[];
  logs: DeliveryLog[];
  payments: PaymentRecord[];
  now?: Date;
}

export function parseVoiceCommand(ctx: VoiceContext): VoiceAssistantReply {
  const now = ctx.now ?? new Date();
  const q = ctx.query.trim();
  const ql = q.toLowerCase();
  const todayStr = toDateStr(now);
  const tomorrowStr = toDateStr(addDays(now, 1));
  const monthPrefix = todayStr.slice(0, 7);

  if (!q) {
    return {
      spokenText: ctx.lang === 'te' ? 'దయచేసి మీ ప్రశ్న చెప్పండి లేదా టైప్ చేయండి.' : 'Please speak or type a command.',
      cardTitle: ctx.lang === 'te' ? 'వాయిస్ సహాయకుడు' : 'Voice Assistant',
      cardBody: ctx.lang === 'te' ? 'బిల్లు, పాలు ఆపడం, లేదా వ్యాపారుల గురించి అడగండి.' : 'Ask about your bill, pausing milk, or nearby vendors.',
    };
  }

  // 1. Discovery by PIN code
  const pinMatch = q.match(/\b([1-9][0-9]{5})\b/);
  const wantsVendorLookup =
    pinMatch !== null ||
    ql.includes('vendor') ||
    ql.includes('milkman') ||
    ql.includes('buffalo') ||
    ql.includes('cow') ||
    q.includes('గేదె') ||
    q.includes('ఆవు') ||
    q.includes('ఎవరు') ||
    q.includes('పాల');

  if (
    wantsVendorLookup &&
    !ql.includes('bill') &&
    !q.includes('బిల్లు') &&
    !ql.includes('pause') &&
    !q.includes('ఆప') &&
    !ql.includes('extra') &&
    !q.includes('అదన') &&
    !ql.includes('deliver') &&
    !q.includes('వేసా')
  ) {
    const targetPin = pinMatch ? pinMatch[1] : ctx.pincode;
    const unlocked = isDiscoveryUnlockedForPincode(targetPin, ctx.vendors);
    const matching = ctx.vendors.filter((v) => v.verified && v.pincodes.includes(targetPin));

    if (!unlocked || matching.length === 0) {
      const msg =
        ctx.lang === 'te'
          ? `${targetPin} పిన్ కోడ్‌లో ఇంకా ధృవీకరించబడిన వ్యాపారులు లేరు. ప్రస్తుతం 522408 మరియు 522601 అందుబాటులో ఉన్నాయి.`
          : `No verified vendors listed in ${targetPin} yet. Pilot discovery is live in 522408 and 522601.`;
      return { spokenText: msg, cardTitle: `${targetPin} Discovery`, cardBody: msg };
    }

    const summary = matching
      .map((v) => `${ctx.lang === 'te' ? v.dairyNameTe : v.dairyName} (Buffalo ₹${v.buffaloRate}/L, Cow ₹${v.cowRate}/L)`)
      .join('\n');
    const spoken =
      ctx.lang === 'te'
        ? `${targetPin} లో ${matching.length} ధృవీకరించబడిన పాల కేంద్రాలు ఉన్నాయి.`
        : `Found ${matching.length} verified dairy vendors in ${targetPin}.`;
    return {
      spokenText: spoken,
      cardTitle: ctx.lang === 'te' ? `${targetPin} లోని పాల కేంద్రాలు` : `Verified Vendors in ${targetPin}`,
      cardBody: summary,
    };
  }

  // 2. Vendor commands: morning demand or mark delivered
  if (ctx.role === 'vendor') {
    if (ql.includes('total') || ql.includes('needed') || ql.includes('demand') || q.includes('ఎన్ని లీటర్లు') || q.includes('మొత్తం')) {
      const d = computeMorningDemand(ctx.vendorSubs, ctx.overrides, todayStr);
      const body =
        ctx.lang === 'te'
          ? `ఈ రోజు కావలసిన పాలు: గేదె పాలు ${d.buffaloLitres} లీ., ఆవు పాలు ${d.cowLitres} లీ. (${d.pausedCount} ఇళ్ళు ఆపాయి).`
          : `Today's milk needed: ${d.buffaloLitres}L Buffalo, ${d.cowLitres}L Cow (${d.pausedCount} paused).`;
      return {
        spokenText: body,
        cardTitle: ctx.lang === 'te' ? 'ఉదయం పాల అవసరం' : "Today's Demand",
        cardBody: body,
      };
    }

    if (ql.includes('deliver') || ql.includes('mark') || q.includes('వేసా') || q.includes('డెలివరీ')) {
      const targetSub = ctx.vendorSubs.find((s) => {
        const full = s.customerName.trim().toLowerCase();
        const first = full.split(/\s+/)[0];
        return (full.length >= 2 && ql.includes(full)) || (first.length >= 2 && ql.includes(first));
      });
      if (!targetSub) {
        return {
          spokenText:
            ctx.lang === 'te'
              ? 'మీ రూట్‌లో ఆ పేరుతో కస్టమర్ కనబడలేదు. దయచేసి కస్టమర్ పేరును స్పష్టంగా చెప్పండి.'
              : 'No matching customer name found on your route. Please include the customer name.',
          cardTitle: ctx.lang === 'te' ? 'కస్టమర్ కనబడలేదు' : 'Route Match',
          cardBody:
            ctx.lang === 'te'
              ? 'తప్పు డెలివరీని నివారించడానికి స్పష్టమైన కస్టమర్ పేరు అవసరం.'
              : 'Please specify a customer name from your route to avoid marking the wrong household.',
        };
      }
      const litMatch = q.match(/(-?\d+(?:\.\d+)?)\s*(?:l|లీ)/i);
      const parsedLitres = parseSafeVoiceLitres(
        litMatch ? Number(litMatch[1]) : undefined,
        targetSub.dailyLitres
      );
      if (parsedLitres === null) {
        const badLitMsg =
          ctx.lang === 'te'
            ? 'లీటర్లు 0.25L నుండి 50L మధ్య ఉండాలి.'
            : 'Quantity must be between 0.25L and 50L.';
        return {
          spokenText: badLitMsg,
          cardTitle: ctx.lang === 'te' ? 'సరైన పరిమాణం ఇవ్వండి' : 'Invalid Quantity',
          cardBody: badLitMsg,
          blockedReason: badLitMsg,
        };
      }
      return {
        spokenText:
          ctx.lang === 'te'
            ? `${targetSub.customerName} కు ${parsedLitres} లీటర్ డెలివరీ మార్క్ చేయాలా?`
            : `Confirm marking ${parsedLitres}L delivered to ${targetSub.customerName}?`,
        cardTitle: ctx.lang === 'te' ? 'డెలివరీ నిర్ధారణ' : 'Confirm Delivery Mark',
        cardBody: `${targetSub.customerName} • ${parsedLitres}L (${targetSub.street})`,
        proposal: {
          id: `prop-${Date.now()}`,
          kind: 'mark_delivered',
          title:
            ctx.lang === 'te'
              ? `${targetSub.customerName} కు ${parsedLitres} లీ. వేసాను`
              : `Mark ${parsedLitres}L Delivered to ${targetSub.customerName}`,
          subtitle: targetSub.street,
          subscriptionId: targetSub.id,
          date: todayStr,
          litres: parsedLitres,
        },
      };
    }
  }

  // 3. Customer Bill check
  if (ql.includes('bill') || ql.includes('amount') || ql.includes('due') || q.includes('బిల్లు') || q.includes('ఎంత')) {
    if (!ctx.customerSub) {
      return {
        spokenText: ctx.lang === 'te' ? 'మీకు ఇంకా యాక్టివ్ సబ్‌స్క్రిప్షన్ లేదు.' : 'You do not have an active milk subscription yet.',
        cardTitle: ctx.lang === 'te' ? 'బిల్లు వివరాలు' : 'Monthly Bill',
        cardBody: ctx.lang === 'te' ? 'ముందుగా పాల వ్యాపారిని ఎంచుకోండి.' : 'Subscribe to a local dairy vendor first.',
      };
    }
    const bill = computeMonthlyBill(ctx.customerSub, ctx.logs, ctx.payments, monthPrefix);
    const body =
      ctx.lang === 'te'
        ? `ఈ నెల మొత్తం ${bill.totalLitres} లీటర్లు (${bill.deliveredDays} రోజులు). మొత్తం బిల్లు ₹${bill.grossAmount}, బాకీ ₹${bill.balanceDue}.`
        : `This month: ${bill.totalLitres}L over ${bill.deliveredDays} days. Gross ₹${bill.grossAmount}, Balance due ₹${bill.balanceDue}.`;
    return {
      spokenText: body,
      cardTitle: ctx.lang === 'te' ? 'ఈ నెల బిల్లు' : 'Current Month Bill',
      cardBody: body,
    };
  }

  // 4. Customer Pause Tomorrow
  if (ql.includes('pause') || ql.includes('stop') || ql.includes('skip') || q.includes('ఆప') || q.includes('వద్దు')) {
    if (!ctx.customerSub) {
      return {
        spokenText: ctx.lang === 'te' ? 'సబ్‌స్క్రిప్షన్ కనబడలేదు.' : 'No active subscription found.',
        cardTitle: 'Pause Milk',
        cardBody: 'Please subscribe to a vendor first.',
      };
    }
    const vendor = ctx.vendors.find((v) => v.id === ctx.customerSub?.vendorId);
    const gate = canModifyForDate(tomorrowStr, now, vendor?.cutoffHour ?? 21);
    if (!gate.allowed) {
      const blockedMsg =
        ctx.lang === 'te'
          ? 'రాత్రి 9:00 గం. గడువు దాటినందున రేపటి పాలు ఆపలేము. ఎల్లుండి కోసం మార్చవచ్చు.'
          : '9:00 PM cut-off has passed for tomorrow. You can pause for the day after tomorrow.';
      return {
        spokenText: blockedMsg,
        cardTitle: ctx.lang === 'te' ? 'గడువు దాటింది (రాత్రి 9 గం.)' : 'Cut-off Passed (9 PM)',
        cardBody: blockedMsg,
        blockedReason: blockedMsg,
      };
    }
    return {
      spokenText:
        ctx.lang === 'te'
          ? `రేపు (${tomorrowStr}) పాలు ఆపడానికి నిర్ధారించండి.`
          : `Please confirm pausing tomorrow's milk (${tomorrowStr}).`,
      cardTitle: ctx.lang === 'te' ? 'నిర్ధారణ అవసరం' : 'Confirm Change (Cut-off OK)',
      cardBody:
        ctx.lang === 'te'
          ? `రేపు (${tomorrowStr}) ${ctx.customerSub.dailyLitres} లీ. పాలు ఆపండి`
          : `Pause ${ctx.customerSub.dailyLitres}L ${ctx.customerSub.milkType} milk for ${tomorrowStr}`,
      proposal: {
        id: `prop-${Date.now()}`,
        kind: 'pause_tomorrow',
        title: ctx.lang === 'te' ? 'రేపు పాలు ఆపండి' : `Pause Tomorrow (${tomorrowStr})`,
        subtitle: `${ctx.customerSub.dailyLitres}L ${ctx.customerSub.milkType}`,
        subscriptionId: ctx.customerSub.id,
        date: tomorrowStr,
      },
    };
  }

  // 5. Customer Extra Milk Tomorrow
  if (ql.includes('extra') || ql.includes('add') || ql.includes('more') || q.includes('అదన') || q.includes('ఎక్కువ')) {
    if (!ctx.customerSub) {
      return {
        spokenText: ctx.lang === 'te' ? 'సబ్‌స్క్రిప్షన్ కనబడలేదు.' : 'No active subscription found.',
        cardTitle: 'Extra Milk',
        cardBody: 'Please subscribe to a vendor first.',
      };
    }
    const vendor = ctx.vendors.find((v) => v.id === ctx.customerSub?.vendorId);
    const gate = canModifyForDate(tomorrowStr, now, vendor?.cutoffHour ?? 21);
    const litMatch = q.match(/(-?\d+(?:\.\d+)?)\s*(?:l|లీ)/i);
    const extraLitres = parseSafeVoiceLitres(litMatch ? Number(litMatch[1]) : undefined, 1);

    if (extraLitres === null) {
      const badLitMsg =
        ctx.lang === 'te'
          ? 'అదనపు పాలు 0.25L నుండి 50L మధ్య ఉండాలి.'
          : 'Extra quantity must be between 0.25L and 50L.';
      return {
        spokenText: badLitMsg,
        cardTitle: ctx.lang === 'te' ? 'సరైన పరిమాణం ఇవ్వండి' : 'Invalid Quantity',
        cardBody: badLitMsg,
        blockedReason: badLitMsg,
      };
    }

    if (!gate.allowed) {
      const blockedMsg =
        ctx.lang === 'te'
          ? 'రాత్రి 9:00 గం. గడువు దాటినందున రేపు అదనపు పాలు బుక్ చేయలేము.'
          : '9:00 PM cut-off has passed for tomorrow. Extra requests now apply to the day after tomorrow.';
      return {
        spokenText: blockedMsg,
        cardTitle: ctx.lang === 'te' ? 'గడువు దాటింది (రాత్రి 9 గం.)' : 'Cut-off Passed (9 PM)',
        cardBody: blockedMsg,
        blockedReason: blockedMsg,
      };
    }
    return {
      spokenText:
        ctx.lang === 'te'
          ? `రేపు +${extraLitres} లీటర్ అదనపు పాలు బుక్ చేయడానికి నిర్ధారించండి.`
          : `Please confirm adding +${extraLitres}L extra milk for tomorrow.`,
      cardTitle: ctx.lang === 'te' ? 'అదనపు పాల నిర్ధారణ' : 'Confirm Extra Milk (Cut-off OK)',
      cardBody:
        ctx.lang === 'te'
          ? `రేపు (${tomorrowStr}) +${extraLitres} లీ. అదనపు పాలు`
          : `Add +${extraLitres}L extra milk for ${tomorrowStr}`,
      proposal: {
        id: `prop-${Date.now()}`,
        kind: 'extra_tomorrow',
        title: ctx.lang === 'te' ? `రేపు +${extraLitres} లీ. అదనపు పాలు` : `Add +${extraLitres}L Extra (${tomorrowStr})`,
        subtitle: ctx.customerSub.street,
        subscriptionId: ctx.customerSub.id,
        date: tomorrowStr,
        litres: extraLitres,
      },
    };
  }

  const fallback =
    ctx.lang === 'te'
      ? "మీరు ఇలా అడగవచ్చు: 'ఈ నెల బిల్లు ఎంత?', 'రేపు పాలు ఆపండి', లేదా '522408 లో గేదె పాలు'."
      : "Try saying: 'What is my bill?', 'Pause tomorrow milk', 'Add 1L extra', or 'Find vendors in 522408'.";
  return {
    spokenText: fallback,
    cardTitle: ctx.lang === 'te' ? 'సహాయం' : 'Try These Commands',
    cardBody: fallback,
  };
}
