// A rule ID is part of the audit trail. Bump the version for any change to matching or precedence.
export const ruleVersion = 'bfsi-rules-v1'

export const categories = {
  banking: 'Banking',
  'financial-services': 'Financial services',
  'monetary-policy': 'Monetary policy',
  regulation: 'Regulation and supervision',
  insurance: 'Insurance',
  'financial-markets': 'Financial markets',
  fintech: 'Fintech and payments',
  nbfc: 'Non-banking financial companies',
  economy: 'Economy and public finance',
  'government-schemes': 'Government schemes and financial inclusion'
}

// Phrases use whole normalized tokens. A category can receive more than one signal.
export const rules = [
  ['banking.credit', 'banking', 'banking|bank loan|bank loans|bank deposits|bank credit|bank lending|banking sector|financial intermediation|bank guarantee|bank deposit|deposit rates|fixed deposits|fixed deposit|savings account|current bank account|loan growth|personal loans|home loan|home loans|credit cards|credit card|non performing assets|bad loans|priority sector lending|scheduled commercial banks|public sector banks|private sector banks|cooperative banks|co operative banks|bank branches|bank fraud|lending rates|deposit insurance|bank capital|bank merger|बैंकिंग|बैंक ऋण'],
  ['services.credit', 'financial-services', 'financial services|financial institutions|bankruptcy|insolvency|credit bureau|credit rating|credit score|asset management|pension fund|pension funds|pension scheme|pension schemes|pension sector|retirement savings|national pension system|microfinance|micro finance|wealth management|housing finance|financial stability'],
  ['policy.rates', 'monetary-policy', 'monetary policy|repo rate|reverse repo|standing deposit facility|cash reserve ratio|statutory liquidity ratio|policy rates|policy rate|benchmark rate cut|benchmark rate hike|open market operations|monetary easing|रेपो दर|मौद्रिक नीति'],
  ['regulation.compliance', 'regulation', 'prudential norms|prudential regulations|capital adequacy|know your customer|kyc|anti money laundering|basel iii|liquidity coverage ratio|prompt corrective action|financial regulation|regulatory sandbox|banking regulation act|securities regulation|banking licence|banking license|deposit insurance rules|asset classification norms'],
  ['insurance.cover', 'insurance', 'insurance|insurer|insurers|reinsurance|bancassurance|policyholders|life cover|health cover|term plan|policyholder|sum assured|solvency margin|बीमा'],
  ['markets.securities', 'financial-markets', 'stock market|stock markets|equities|equity market|bond market|bond markets|exchange traded funds|etfs|equity markets|bond yields|bond yield|treasury bills|government securities|g secs|corporate bonds|sovereign bonds|mutual funds|mutual fund|securities market|capital markets|capital market|stock exchange|public offering|ipo|ipos|nifty|sensex|foreign exchange|forex reserves|rupee depreciation|rupee appreciation|debt market|शेयर बाजार'],
  ['fintech.payments', 'fintech', 'fintech|fin tech|digital lending|digital payments|digital banking|payment aggregators|payment aggregator|upi|unified payments interface|imps|neft|rtgs|digital rupee|cbdc|account aggregator|payment banks|payments banks|payment systems|डिजिटल भुगतान'],
  ['nbfc.lending', 'nbfc', 'nbfc|nbfcs|non banking financial company|non banking financial companies|non bank lenders|housing finance companies|shadow banking|microfinance institutions'],
  ['economy.indicators', 'economy', 'gdp|gross domestic product|inflation|consumer price index|wholesale price index|fiscal deficit|current account deficit|fiscal policy|union budget|economic survey|tax revenue|government borrowing|india budget|public debt|fiscal consolidation|goods and services tax|economic growth|महंगाई|मुद्रास्फीति'],
  ['schemes.inclusion', 'government-schemes', 'financial inclusion|jan dhan|kisan credit card|pm svanidhi|pradhan mantri mudra yojana|pmjdy|pmjjby|pmsby|pm mudra|mudra loans|atal pension yojana|direct benefit transfer|credit guarantee scheme|stand up india|sukanya samriddhi|जन धन योजना']
]

// Match an entity once per capture, even when several aliases are present.
export const entities = [
  ['RBI', 'Reserve Bank of India', 'REGULATOR', 'banking', 'rbi|reserve bank of india|भारतीय रिजर्व बैंक'],
  ['SEBI', 'Securities and Exchange Board of India', 'REGULATOR', 'financial-markets', 'sebi|securities and exchange board of india|सेबी'],
  ['IRDAI', 'Insurance Regulatory and Development Authority of India', 'REGULATOR', 'insurance', 'irdai|insurance regulatory and development authority of india'],
  ['PFRDA', 'Pension Fund Regulatory and Development Authority', 'REGULATOR', 'financial-services', 'pfrda|pension fund regulatory and development authority'],
  ['IFSCA', 'International Financial Services Centres Authority', 'REGULATOR', 'financial-services', 'ifsca|international financial services centres authority'],
  ['NPCI', 'National Payments Corporation of India', 'PAYMENT_OPERATOR', 'fintech', 'npci|national payments corporation of india'],
  ['SBI', 'State Bank of India', 'BANK', 'banking', 'sbi|state bank of india'],
  ['HDFC', 'HDFC Bank', 'BANK', 'banking', 'hdfc bank'],
  ['ICICI', 'ICICI Bank', 'BANK', 'banking', 'icici bank'],
  ['AXIS', 'Axis Bank', 'BANK', 'banking', 'axis bank'],
  ['NABARD', 'National Bank for Agriculture and Rural Development', 'FINANCIAL_INSTITUTION', 'banking', 'nabard|national bank for agriculture and rural development'],
  ['SIDBI', 'Small Industries Development Bank of India', 'FINANCIAL_INSTITUTION', 'banking', 'sidbi|small industries development bank of india'],
  ['LIC', 'Life Insurance Corporation of India', 'INSURER', 'insurance', 'life insurance corporation of india|lic of india'],
  ['NSE', 'National Stock Exchange of India', 'EXCHANGE', 'financial-markets', 'nse|national stock exchange of india'],
  ['BSE', 'BSE Limited', 'EXCHANGE', 'financial-markets', 'bse|bombay stock exchange'],
  ['NHB', 'National Housing Bank', 'FINANCIAL_INSTITUTION', 'financial-services', 'national housing bank'],
  ['FINMIN', 'Ministry of Finance', 'MINISTRY', 'economy', 'ministry of finance|finance ministry']
].map(([key, name, entityType, category, terms]) => ({ key, name, entityType, category, aliases: terms.split('|') }))

export const exclusions = [
  ['CAREERS', 'recruitment|vacancy|vacancies|admit card|exam results|exam pattern|exam dates|exam date|exam preparation|recruiting|jobs notification|job notification|job openings|career opportunities|answer key|syllabus|jobs alert|job alert'],
  ['PROMOTION', 'sponsored content|advertorial|paid promotion|coupon code|apply now|limited time offer|partner content'],
  ['TRADING_TIP', 'stocks to buy|stock tips|buy sell or hold|intraday tips|target price|multibagger stocks|best stocks to buy'],
  ['NON_FINANCIAL', 'river bank|river banks|blood bank|blood banks|food bank|seed bank|question bank|bank holiday list|baseball|runs batted in|cricket score|box office collection'],
  ['SITE_NOTICE', 'tender notice|invitation for bids|maintenance of premises|supply of furniture|website maintenance']
]

export const actions = 'circular|notification|directions|directive|penalty|penalties|imposes|licence cancellation|license cancellation|cancels licence|cancels license|regulations|regulation|regulatory|guidelines|framework|compliance|amendment|amendments|master direction|master directions|supersedes|withdraws|sanctions|advisory|restrictions|norms|draft rules|final rules|अधिसूचना'
