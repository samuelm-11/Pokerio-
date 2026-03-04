import { useState, useCallback } from ‘react’;
import {
View, Text, TouchableOpacity, ScrollView,
StyleSheet, SafeAreaView, Dimensions,
StatusBar, Modal,
} from ‘react-native’;

const SW = Dimensions.get(‘window’).width;
const SH = Dimensions.get(‘window’).height;

// =============================================================
// MOTEUR GTO v2 - TABLE PLEINE 6-9 JOUEURS
// Sizing exact / All-in SPR / Relance adverse / Multiway
// =============================================================

var RANKS   = [‘2’,‘3’,‘4’,‘5’,‘6’,‘7’,‘8’,‘9’,‘T’,‘J’,‘Q’,‘K’,‘A’];
var SUITS   = [‘s’,‘h’,‘d’,‘c’];
var SUIT_SYM   = { s:’\u2660’, h:’\u2665’, d:’\u2666’, c:’\u2663’ };
var SUIT_COLOR = { s:’#e8e0d0’, h:’#e84444’, d:’#e84444’, c:’#e8e0d0’ };

function rankVal(r) { return RANKS.indexOf(r) + 2; }

// ── Evaluation de main ─────────────────────────────────────
function evalHand(cards) {
if (!cards || cards.length < 2) return { label:‘Inconnue’, score:0, color:’#888’ };
var suits  = cards.map(function(c){return c[1];});
var rnkStr = cards.map(function(c){return c[0];});
var vals   = cards.map(function(c){return rankVal(c[0]);}).sort(function(a,b){return b-a;});

var rc = {}; rnkStr.forEach(function(r){rc[r]=(rc[r]||0)+1;});
var counts = Object.values(rc).sort(function(a,b){return b-a;});
var sc = {}; suits.forEach(function(s){sc[s]=(sc[s]||0)+1;});
var maxSuit = Math.max.apply(null, Object.values(sc));
var isFlush = maxSuit >= 5;

var uniq = […new Set(vals)].sort(function(a,b){return a-b;});
var isStraight = false;
for (var i=0; i<=uniq.length-5; i++) {
if (uniq[i+4]-uniq[i]===4 && uniq.slice(i,i+5).length===5) { isStraight=true; break; }
}
if (uniq.includes(14)&&uniq.includes(2)&&uniq.includes(3)&&uniq.includes(4)&&uniq.includes(5)) isStraight=true;

if (isFlush&&isStraight) return {label:‘Quinte Flush Royale’,score:100,color:’#00e5a0’};
if (counts[0]===4)        return {label:‘Carre’,score:97,color:’#00e5a0’};
if (counts[0]===3&&counts[1]===2) return {label:‘Full House’,score:94,color:’#00e5a0’};
if (isFlush)              return {label:‘Couleur’,score:88,color:’#00e5a0’};
if (isStraight)           return {label:‘Suite’,score:82,color:’#00e5a0’};
if (counts[0]===3)        return {label:‘Brelan’,score:74,color:’#7ec8ff’};
if (counts[0]===2&&counts[1]===2) return {label:‘Deux Paires’,score:62,color:’#7ec8ff’};
if (counts[0]===2) {
var pr = Object.entries(rc).find(function(e){return e[1]===2;})[0];
var inHole = cards.slice(0,2).some(function(c){return c[0]===pr;});
return {label:‘Paire de ‘+pr,score:inHole?55:36,color:’#f0c040’};
}
var hi = vals[0];
if (hi>=14) return {label:‘Hauteur As’,score:20,color:’#e84444’};
if (hi>=13) return {label:‘Hauteur Roi’,score:16,color:’#e84444’};
return {label:‘Hauteur ‘+RANKS[hi-2],score:11,color:’#e84444’};
}

// ── Monte Carlo equity ──────────────────────────────────────
function mcEquity(hero, board, numOpponents, iters) {
iters = iters || 700;
numOpponents = numOpponents || 1;
var deck = [];
RANKS.forEach(function(r){ SUITS.forEach(function(s){
var c=r+s;
if (!hero.includes(c)&&!board.includes(c)) deck.push(c);
});});

var wins=0, needed=5-board.length;
for (var i=0;i<iters;i++) {
var sh = deck.slice().sort(function(){return Math.random()-0.5;});
var runout = sh.slice(0,needed);
var fb = board.concat(runout);
var heroScore = evalHand(hero.concat(fb)).score;
var idx = needed;
var best = heroScore;
var heroWins = true;
for (var o=0;o<numOpponents;o++) {
var vh = sh.slice(idx,idx+2); idx+=2;
var vs = evalHand(vh.concat(fb)).score;
if (vs>heroScore) { heroWins=false; break; }
if (vs===heroScore) best=heroScore;
}
if (heroWins) wins++;
else if (best===heroScore) wins+=0.5;
}
return Math.round((wins/iters)*100);
}

// ── Outs & draws ───────────────────────────────────────────
function getOuts(hero, board) {
if (!board||board.length===0) return {outs:0,draws:[],fdOuts:0,sdOuts:0};
var all=hero.concat(board);
var suits=all.map(function(c){return c[1];});
var sc={}; suits.forEach(function(s){sc[s]=(sc[s]||0)+1;});
var maxS=Math.max.apply(null,Object.values(sc));
var draws=[],outs=0,fdOuts=0,sdOuts=0;

if (maxS===4) { draws.push(‘Flush draw (9 outs)’); outs+=9; fdOuts=9; }
if (maxS===3&&board.length<5) { draws.push(‘Backdoor flush (1.5 outs)’); outs+=1; }

var vals=[…new Set(all.map(function(c){return rankVal(c[0]);}))].sort(function(a,b){return a-b;});
var maxConsec=1,cur=1;
for (var i=1;i<vals.length;i++) {
if (vals[i]-vals[i-1]===1){cur++;maxConsec=Math.max(maxConsec,cur);}
else if (vals[i]-vals[i-1]>1) cur=1;
}
if (maxConsec>=4) { draws.push(‘Open ended straight (8 outs)’); outs+=8; sdOuts=8; }
else if (maxConsec===3) { draws.push(‘Gutshot straight (4 outs)’); outs+=4; sdOuts=4; }

if (fdOuts>0&&sdOuts>0) draws.push(‘Combo draw (’ +(fdOuts+sdOuts)+’ outs) !!’);

var boardVals=board.map(function(c){return rankVal(c[0]);});
var maxB=Math.max.apply(null,boardVals);
var oc=hero.filter(function(c){return rankVal(c[0])>maxB;}).length;
if (oc===2&&evalHand(all).score<40){ draws.push(‘2 overcards (6 outs)’); outs+=6; }

return {outs:outs,draws:draws,fdOuts:fdOuts,sdOuts:sdOuts};
}

// ── Texture du board ────────────────────────────────────────
function boardTexture(board) {
if (!board||board.length===0) return ‘Preflop’;
var suits=board.map(function(c){return c[1];});
var sc={}; suits.forEach(function(s){sc[s]=(sc[s]||0)+1;});
var maxS=Math.max.apply(null,Object.values(sc));
var vals=board.map(function(c){return rankVal(c[0]);}).sort(function(a,b){return a-b;});
var connected=false;
for (var i=1;i<vals.length;i++) if (vals[i]-vals[i-1]<=2) connected=true;
var highCard=Math.max.apply(null,vals)>=12;

if (maxS>=3) return ‘Monotone \u26a0\ufe0f’;
if (maxS===2&&connected) return ‘Humide tres connecte’;
if (maxS===2) return ‘Semi-humide’;
if (connected) return ‘Connecte rainbow’;
if (highCard) return ‘Sec high card’;
return ‘Sec rainbow’;
}

// ── SPR & All-in threshold ──────────────────────────────────
function calcSPR(stack, pot) {
if (!pot||pot===0) return 999;
return Math.round((stack/pot)*10)/10;
}

function getAllinAdvice(spr, handScore, equity, numOpponents) {
// Threshold pour commit selon SPR et joueurs
var threshold = numOpponents > 2 ? 70 : 55;
if (spr < 1) {
if (handScore >= 45 || equity >= 45) return { commit: true, reason: ‘SPR < 1 : tu es commit, joue le tapis avec top pair+’ };
return { commit: false, reason: ‘SPR < 1 mais main trop faible - fold si possible’ };
}
if (spr < 3) {
if (handScore >= 62 || equity >= 55) return { commit: true, reason: ‘SPR court (’+spr+’) : deux paires+ justifie le tapis’ };
return { commit: false, reason: ‘SPR court mais attends mieux que top pair seule’ };
}
if (spr < 6) {
if (handScore >= 74 || equity >= 65) return { commit: true, reason: ‘SPR moyen (’+spr+’) : brelan+ = joue pour le tapis’ };
return { commit: false, reason: ‘SPR moyen : besoin de brelan+ pour committer’ };
}
if (handScore >= 88 || equity >= 75) return { commit: true, reason: ‘SPR profond (’+spr+’) : main tres forte, joue pour le tapis’ };
return { commit: false, reason: ‘SPR profond (’+spr+’) : besoin de couleur/suite+ pour tapis’ };
}

// ── Sizing optimal ──────────────────────────────────────────
function getBetSizing(pot, stack, handScore, texture, street, numOpponents, equity) {
var wetBoard = texture.includes(‘Humide’)||texture.includes(‘Monotone’)||texture.includes(‘connecte’);
var sizingPct, reason;

// Multiway : plus grand sizing
var multiAdj = numOpponents > 2 ? 1.25 : 1.0;

if (street === ‘preflop’) {
var openSize = numOpponents > 4 ? 3.0 : 2.5;
return {
pct: null,
amount: null,
openSize: openSize,
threeBet: null,
reason: ’Open raise : ’+openSize+‘x les blindes depuis ta position’
};
}

if (handScore >= 88) {
sizingPct = wetBoard ? 85 : 60;
reason = ‘Main tres forte : bet grand pour extraire max value’;
} else if (handScore >= 74) {
sizingPct = wetBoard ? 75 : 55;
reason = wetBoard ? ‘Board humide : protege ta main forte’ : ‘Value bet solide’;
} else if (handScore >= 55) {
sizingPct = wetBoard ? 65 : 45;
reason = ‘Main correcte : bet moyen pour value/information’;
} else if (equity >= 40) {
// Draw / semi-bluff
sizingPct = 55;
reason = ‘Semi-bluff : bet pour fold equity + chance de toucher’;
} else {
sizingPct = 33;
reason = ‘Bluff small ou check preferable’;
}

sizingPct = Math.round(sizingPct * multiAdj);
if (numOpponents > 2) reason += ’ (multiway : sizing augmente)’;

var amount = Math.round((pot * sizingPct / 100) * 100) / 100;
amount = Math.min(amount, stack); // cap au stack

return { pct: sizingPct, amount: amount, reason: reason };
}

// ── Strategie vs relance adverse ────────────────────────────
function vsReraise(heroCards, board, pot, callAmount, stack, handEval, equity, numOpponents) {
var potAfterCall = pot + callAmount;
var potOddsPct = Math.round((callAmount / (pot + callAmount)) * 100);
var spr = calcSPR(stack - callAmount, potAfterCall);
var allIn = callAmount >= stack;

var tips = [];
var action, color, sizing;

// Implied odds adjustment
var impliedMultiplier = board.length === 0 ? 2.5 : 1.5;
var effectiveEquity = equity + (allIn ? 0 : Math.min(15, equity * 0.2));

if (allIn) {
// Situation all-in : pure equity
if (equity >= potOddsPct) {
action = ‘CALL ALL-IN’;
color = ‘#00e5a0’;
tips = [
‘Equite ‘+equity+’% > pot odds ‘+potOddsPct+’% : CALL CORRECT’,
‘Sur le long terme ce call est profitable’,
‘Resultat = variance mais decision +EV’
];
} else {
action = ‘FOLD’;
color = ‘#e84444’;
tips = [
‘Equite ‘+equity+’% < pot odds ‘+potOddsPct+’% : FOLD CORRECT’,
‘Payer ‘+callAmount+’$ pour gagner ‘+pot+’$ sans equite suffisante’,
‘Conserve ton stack pour de meilleures situations’
];
}
return { action:action, color:color, tips:tips, sizing:null, potOdds:potOddsPct+’%’, isAllIn:true };
}

if (handEval.score >= 88 || equity >= 70) {
// Main tres forte vs relance
if (spr < 4) {
action = ‘RE-RELANCE / TAPIS’;
color = ‘#00e5a0’;
sizing = ‘TAPIS ($’+stack+’)’;
tips = [
‘Main premium vs relance + SPR court = TAPIS’,
‘Ne laisse pas l adversaire realiser son equite’,
‘SPR ‘+spr+’ : commit total justifie avec ‘+handEval.label
];
} else {
action = ‘RE-RELANCE’;
color = ‘#00e5a0’;
var reraise = Math.round(callAmount * 2.8 * 100)/100;
sizing = ‘3x la relance ($’+reraise+’)’;
tips = [
‘Main forte (’+handEval.label+’) : re-relance pour valeur’,
‘Sizing : ‘+reraise+’$ (3x la relance adverse)’,
‘Construis le pot avec ta main forte’
];
}
} else if (equity >= potOddsPct + 10) {
// Bonne equite avec implied odds
action = ‘CALL’;
color = ‘#7ec8ff’;
sizing = null;
tips = [
‘Equite ‘+equity+’% bien au dessus des pot odds ‘+potOddsPct+’%’,
‘Call pour realiser ton equite’,
numOpponents > 2 ? ‘Multiway : sois prudent post-flop avec main marginale’ : ‘En tete-a-tete : continue avec confiance’
];
} else if (effectiveEquity >= potOddsPct) {
action = ‘CALL’;
color = ‘#f0c040’;
sizing = null;
tips = [
‘Pot odds limites : ‘+potOddsPct+’% requis, tu as ~‘+equity+’%’,
‘Les implied odds sauvent ce call si tu touches’,
‘Joue prudemment si tu ne touches pas le flop’
];
} else {
action = ‘FOLD’;
color = ‘#e84444’;
sizing = null;
tips = [
‘Pas assez d equite face a la relance adverse’,
‘Tu payes ‘+potOddsPct+’% mais ton equite est ‘+equity+’%’,
numOpponents > 2 ? ‘En multiway : ton equite est encore moins bonne’ : ‘Fold et attends une meilleure situation’
];
}

return { action:action, color:color, sizing:sizing, tips:tips, potOdds:potOddsPct+’%’, isAllIn:false };
}

// ── Ranges preflop par position ─────────────────────────────
var PF_RANGES = {
BTN:[‘AA’,‘KK’,‘QQ’,‘JJ’,‘TT’,‘99’,‘88’,‘77’,‘66’,‘55’,‘44’,‘33’,‘22’,‘AKs’,‘AQs’,‘AJs’,‘ATs’,‘A9s’,‘A8s’,‘A7s’,‘A6s’,‘A5s’,‘A4s’,‘A3s’,‘A2s’,‘AKo’,‘AQo’,‘AJo’,‘ATo’,‘A9o’,‘A8o’,‘A7o’,‘A6o’,‘KQs’,‘KJs’,‘KTs’,‘K9s’,‘KQo’,‘KJo’,‘KTo’,‘QJs’,‘QTs’,‘Q9s’,‘QJo’,‘QTo’,‘JTs’,‘J9s’,‘J8s’,‘JTo’,‘T9s’,‘T8s’,‘T7s’,‘98s’,‘97s’,‘87s’,‘86s’,‘76s’,‘75s’,‘65s’,‘64s’,‘54s’],
CO: [‘AA’,‘KK’,‘QQ’,‘JJ’,‘TT’,‘99’,‘88’,‘77’,‘66’,‘55’,‘44’,‘33’,‘AKs’,‘AQs’,‘AJs’,‘ATs’,‘A9s’,‘A8s’,‘A7s’,‘A5s’,‘A4s’,‘AKo’,‘AQo’,‘AJo’,‘ATo’,‘A9o’,‘KQs’,‘KJs’,‘KTs’,‘KQo’,‘KJo’,‘QJs’,‘QTs’,‘Q9s’,‘QJo’,‘JTs’,‘J9s’,‘T9s’,‘T8s’,‘98s’,‘87s’,‘76s’,‘65s’],
HJ: [‘AA’,‘KK’,‘QQ’,‘JJ’,‘TT’,‘99’,‘88’,‘77’,‘66’,‘55’,‘44’,‘AKs’,‘AQs’,‘AJs’,‘ATs’,‘A9s’,‘A8s’,‘A5s’,‘AKo’,‘AQo’,‘AJo’,‘ATo’,‘KQs’,‘KJs’,‘KTs’,‘KQo’,‘QJs’,‘QTs’,‘JTs’,‘T9s’,‘98s’,‘87s’,‘76s’],
MP: [‘AA’,‘KK’,‘QQ’,‘JJ’,‘TT’,‘99’,‘88’,‘77’,‘66’,‘AKs’,‘AQs’,‘AJs’,‘ATs’,‘A9s’,‘AKo’,‘AQo’,‘AJo’,‘KQs’,‘KJs’,‘KQo’,‘QJs’,‘JTs’,‘T9s’,‘98s’],
UTG:[‘AA’,‘KK’,‘QQ’,‘JJ’,‘TT’,‘99’,‘88’,‘77’,‘AKs’,‘AQs’,‘AJs’,‘ATs’,‘AKo’,‘AQo’,‘KQs’,‘KJs’,‘QJs’,‘JTs’],
SB: [‘AA’,‘KK’,‘QQ’,‘JJ’,‘TT’,‘99’,‘88’,‘77’,‘66’,‘55’,‘AKs’,‘AQs’,‘AJs’,‘ATs’,‘A9s’,‘A8s’,‘A7s’,‘A5s’,‘A4s’,‘AKo’,‘AQo’,‘AJo’,‘ATo’,‘A9o’,‘KQs’,‘KJs’,‘KTs’,‘KQo’,‘QJs’,‘QTs’,‘JTs’,‘T9s’,‘98s’,‘87s’],
BB: [‘AA’,‘KK’,‘QQ’,‘JJ’,‘TT’,‘99’,‘88’,‘77’,‘66’,‘55’,‘44’,‘33’,‘22’,‘AKs’,‘AQs’,‘AJs’,‘ATs’,‘A9s’,‘A8s’,‘A7s’,‘A6s’,‘A5s’,‘A4s’,‘A3s’,‘A2s’,‘AKo’,‘AQo’,‘AJo’,‘ATo’,‘A9o’,‘A8o’,‘A7o’,‘KQs’,‘KJs’,‘KTs’,‘K9s’,‘K8s’,‘KQo’,‘KJo’,‘KTo’,‘QJs’,‘QTs’,‘Q9s’,‘QJo’,‘JTs’,‘J9s’,‘J8s’,‘T9s’,‘T8s’,‘98s’,‘97s’,‘87s’,‘76s’,‘65s’,‘54s’],
};

function pfNotation(c1,c2) {
var r1=c1[0],r2=c2[0],s1=c1[1],s2=c2[1];
if (r1===r2) return r1+r2;
var v1=rankVal(r1),v2=rankVal(r2);
var hi=v1>v2?r1:r2, lo=v1>v2?r2:r1;
return hi+lo+(s1===s2?‘s’:‘o’);
}

// ── Analyse preflop complete ────────────────────────────────
function preflopAnalysis(hero, position, pot, callAmount, stack, numOpponents) {
var notation = pfNotation(hero[0],hero[1]);
var range = PF_RANGES[position]||PF_RANGES[‘MP’];
var inRange = range.includes(notation);
var r1=hero[0][0],r2=hero[1][0],s1=hero[0][1],s2=hero[1][1];
var v1=rankVal(r1),v2=rankVal(r2);
var hiVal=Math.max(v1,v2), loVal=Math.min(v1,v2);
var suited=s1===s2, isPair=r1===r2;
var isPremium=isPair&&hiVal>=11||notation===‘AKs’||notation===‘AKo’||notation===‘AQs’;
var equity = mcEquity(hero,[],numOpponents,400);

// Multiway ajustement : range plus tight
var multiTight = numOpponents > 3;
if (multiTight && !isPremium && !isPair) {
inRange = inRange && (suited || hiVal >= 12);
}

var sizing = getBetSizing(pot,stack,isPremium?90:inRange?65:20,‘Sec’,
‘preflop’,numOpponents,equity);

// Vs relance adverse
if (callAmount > 0) {
var potOdds = Math.round((callAmount/(pot+callAmount))*100);
var handScore = isPremium?90:inRange?65:25;
var vsR = vsReraise(hero,[],pot,callAmount,stack,{score:handScore,label:notation},equity,numOpponents);
return {
notation:notation, inRange:inRange, equity:equity,
handEval:{label:notation,score:handScore,color:isPremium?’#00e5a0’:inRange?’#7ec8ff’:’#e84444’},
advice:{ action:vsR.action, color:vsR.color, sizing:vsR.sizing,
tips:vsR.tips },
potOdds:vsR.potOdds, draws:[], outs:0, boardTexture:‘Preflop’,
vsReraise:true, sizing:sizing
};
}

// Open standard
var action,color,tips;
if (!inRange) {
action=‘FOLD’; color=’#e84444’;
tips=[’’+notation+’ hors range depuis ‘+position+(multiTight?’ (multiway : joue plus tight)’:’’),
‘Fold et attends une main dans ta range’,
‘Jouer hors range = perdre de l EV sur le long terme’];
} else if (isPremium) {
action=‘RAISE’; color=’#00e5a0’;
tips=[‘Main premium ‘+notation+’ : raise toujours’,
‘Sizing : ‘+sizing.openSize+‘x BB (’+Math.round(sizing.openSize*0.02*100)/100+’$ en NL2)’,
numOpponents>4?‘Table pleine : raise standard, pas de limp’:‘Position favorable : construis le pot’];
} else {
action=‘RAISE’; color=’#7ec8ff’;
tips=[notation+’ dans ta range depuis ’+position,
’Open raise ’+sizing.openSize+‘x BB - ne limp JAMAIS’,
suited?‘Suited : bonne equite implicite si tu touches’:
multiTight?‘Multiway : joue simple post-flop’:‘Position : exploite avec cbet efficace’];
}

return {
notation:notation, inRange:inRange, equity:equity,
handEval:{label:notation,score:isPremium?90:inRange?65:25,
color:isPremium?’#00e5a0’:inRange?’#7ec8ff’:’#e84444’},
advice:{action:action,color:color,sizing:sizing.openSize+‘x BB’,tips:tips},
potOdds:null, draws:[], outs:0, boardTexture:‘Preflop’, sizing:sizing
};
}

// ── Analyse post-flop complete ──────────────────────────────
function postflopAnalysis(hero, board, pot, callAmount, stack, position, street, numOpponents) {
var allCards = hero.concat(board);
var hand = evalHand(allCards);
var outsInfo = getOuts(hero,board);
var equity = mcEquity(hero,board,numOpponents,700);
var texture = boardTexture(board);
var spr = calcSPR(stack,pot);
var allInInfo = getAllinAdvice(spr,hand.score,equity,numOpponents);
var isIP = [‘BTN’,‘CO’,‘HJ’].includes(position);
var isWet = texture.includes(‘Humide’)||texture.includes(‘Monotone’)||texture.includes(‘connecte’);

// Check si vs relance adverse
if (callAmount > 0) {
var potOdds = Math.round((callAmount/(pot+callAmount))*100);
var vsR = vsReraise(hero,board,pot,callAmount,stack,hand,equity,numOpponents);
var sizing2 = getBetSizing(pot+callAmount,stack,hand.score,texture,street,numOpponents,equity);
return {
handEval:hand, equity:equity, potOdds:potOdds+’%’,
advice:{action:vsR.action,color:vsR.color,sizing:vsR.sizing,tips:vsR.tips},
draws:outsInfo.draws, outs:outsInfo.outs,
boardTexture:texture, spr:spr, allInInfo:allInInfo,
sizing:sizing2, mistake:null, vsReraise:true
};
}

// Decision initiale
var sizing = getBetSizing(pot,stack,hand.score,texture,street,numOpponents,equity);
var action,color,tips=[],mistake=null;

// Multiway adjustment : besoin de main plus forte
var multiAdj = numOpponents > 2 ? 12 : 0;

if (hand.score >= 88) {
action=‘VALUE BET / TAPIS’; color=’#00e5a0’;
tips=[’’+hand.label+’ : main tres forte, maximise le pot’,
‘Bet ‘+sizing.pct+’% du pot = $’+sizing.amount,
isWet?‘Board humide : ne donne PAS de carte gratuite aux draws’:
‘Board sec : slowplay possible en position’,
allInInfo.commit?‘SPR ‘+spr+’ : commit justifie, joue pour le tapis’:‘Continue d aggresser sur les prochaines rues’];
} else if (hand.score >= 74) {
action=‘BET VALUE’; color=’#00e5a0’;
tips=[’’+hand.label+’ : bonne main, bet pour valeur’,
‘Sizing recommande : ‘+sizing.pct+’% = $’+sizing.amount,
numOpponents>2?‘Multiway : bet plus grand pour isoler (’+Math.round(sizing.pct*1.25)+’%)’:
isIP?‘En position : controle le pot’:‘Hors position : bet pour info’];
} else if (hand.score >= 55+multiAdj) {
if (equity >= 52) {
action=isWet?‘BET / CHECK’:‘CHECK / BET’; color=’#7ec8ff’;
tips=[’’+hand.label+’ : showdown value, joue small ball’,
isWet?‘Bet ‘+sizing.pct+’% ($’+sizing.amount+’) pour proteger’:‘Check pour pot control’,
numOpponents>2?‘Multiway : sois plus prudent avec main marginale’:‘Heads-up : tu es souvent devant’];
} else {
action=‘CHECK’; color=’#f0c040’;
tips=[‘Main marginale avec ‘+equity+’% equite’,
‘Check pour pot control - evite de grossir le pot’,
‘Call petit bet mais fold face a grosse relance’];
}
} else if (outsInfo.outs >= 8) {
var drawEq = Math.min(outsInfo.outs*(board.length<4?4:2),54);
action=‘SEMI-BLUFF / BET’; color=’#f0c040’;
tips=[’’+outsInfo.draws[0]+’ : semi-bluff profitable’,
‘Bet ‘+sizing.pct+’% = $’+sizing.amount+’ pour fold equity + equite draw’,
drawEq+’% equite avec ‘+outsInfo.outs+’ outs si called’,
numOpponents>2?‘Multiway : semi-bluff moins efficace, prefere check/call’:‘Heads-up : semi-bluff tres efficace’];
} else if (outsInfo.outs >= 4) {
var drawEq2 = outsInfo.outs*(board.length<4?4:2);
action=‘CHECK / CALL PETIT’; color=’#f0c040’;
tips=[‘Gutshot (’+outsInfo.outs+’ outs) : equite limitee (~’+drawEq2+’%)’,
‘Check - call seulement si pot odds corrects’,
‘Fold face a grosse bet si pas les odds’];
} else {
action=‘CHECK / FOLD’; color=’#e84444’;
tips=[’’+hand.label+’ : pas assez fort ‘+
(numOpponents>2?‘en multiway’:’’),
‘Check - fold face a toute bet significative’,
isIP?‘En position tu peux checker et voir une carte gratuite’:
‘Hors position : check et abandonne si bet adverse’];
if (callAmount===0 && hand.score<30 && isWet) {
mistake=’Ne bluff pas ici : board humide + main faible + ’+
(numOpponents>2?‘multiway = bluff -EV’:‘adversaire appelle souvent’);
}
}

// Detection erreurs
if (!mistake) {
if (hand.score>=55 && isWet && action.includes(‘CHECK’) && !action.includes(‘BET’)) {
mistake=‘Attention : board humide avec bonne main = prefere bet pour proteger’;
}
if (numOpponents>2 && hand.score<50 && action.includes(‘BET’) && !action.includes(‘SEMI’)) {
mistake=‘Multiway : evite de bluff avec main faible face a ‘+numOpponents+’ adversaires’;
}
}

return {
handEval:hand, equity:equity, potOdds:null,
advice:{action:action,color:color,
sizing:sizing.pct+’% du pot = $’+sizing.amount,tips:tips},
draws:outsInfo.draws, outs:outsInfo.outs,
boardTexture:texture, spr:spr, allInInfo:allInInfo,
sizing:sizing, mistake:mistake
};
}

// ── Analyse principale ──────────────────────────────────────
function analyze(hero, board, pot, callAmount, stack, position, street, numOpponents) {
if (!hero||hero.filter(Boolean).length<2) return null;
var validHero = hero.filter(Boolean);
var validBoard = board.filter(Boolean);
if (street===‘preflop’||validBoard.length===0) {
return preflopAnalysis(validHero,position,pot,callAmount,stack,numOpponents);
}
return postflopAnalysis(validHero,validBoard,pot,callAmount,stack,position,street,numOpponents);
}

// =============================================================
// UI COMPONENTS
// =============================================================

var POSITIONS = [‘BTN’,‘CO’,‘HJ’,‘MP’,‘UTG’,‘SB’,‘BB’];
var STREETS   = [‘preflop’,‘flop’,‘turn’,‘river’];
var PLAYERS   = [2,3,4,5,6,7,8,9];

function PCard({ rank, suit, size, onPress, empty }) {
var sz = size===‘lg’?54:size===‘md’?40:30;
var fSz = size===‘lg’?15:size===‘md’?12:10;
var col = suit?SUIT_COLOR[suit]:’#555’;
return (
<TouchableOpacity onPress={onPress} disabled={!onPress}
style={[styles.card,{width:sz,height:sz*1.38,borderRadius:6},
empty&&styles.cardEmpty]}>
{rank&&suit?(
<View style={{alignItems:‘center’,justifyContent:‘center’,flex:1}}>
<Text style={{color:col,fontWeight:‘900’,fontSize:fSz,lineHeight:fSz+1}}>{rank}</Text>
<Text style={{color:col,fontSize:fSz+2,lineHeight:fSz+2}}>{SUIT_SYM[suit]}</Text>
</View>
):<Text style={{color:’#3a3a3a’,fontSize:fSz+2}}>+</Text>}
</TouchableOpacity>
);
}

function Badge({ text, color }) {
return (
<View style={[styles.badge,{borderColor:color,backgroundColor:color+‘18’}]}>
<Text style={[styles.badgeText,{color}]}>{text}</Text>
</View>
);
}

function Bar({ score, color }) {
return (
<View style={styles.barBg}>
<View style={[styles.barFill,{width:score+’%’,backgroundColor:color}]}/>
</View>
);
}

function Pill({ label, value, color }) {
return (
<View style={styles.pill}>
<Text style={[styles.pillV,{color:color||’#c9a84c’}]}>{value}</Text>
<Text style={styles.pillL}>{label}</Text>
</View>
);
}

// ── Card Picker ─────────────────────────────────────────────
function Picker({ visible, onSelect, onClose, used }) {
var [selR,setSelR] = useState(null);
var [selS,setSelS] = useState(null);
var ranks=[‘A’,‘K’,‘Q’,‘J’,‘T’,‘9’,‘8’,‘7’,‘6’,‘5’,‘4’,‘3’,‘2’];
var suits=[{k:‘s’,sym:’\u2660’,col:’#e8e0d0’},{k:‘h’,sym:’\u2665’,col:’#e84444’},
{k:‘d’,sym:’\u2666’,col:’#e84444’},{k:‘c’,sym:’\u2663’,col:’#e8e0d0’}];
function confirm(){
if (selR&&selS){ onSelect(selR+selS); setSelR(null); setSelS(null); }
}
return (
<Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
<View style={styles.pBg}>
<View style={styles.pBox}>
<Text style={styles.pTitle}>Choisir une carte</Text>
<Text style={styles.pSub}>RANG</Text>
<View style={styles.rankGrid}>
{ranks.map(function(r){
var isUsed=suits.some(function(s){return used.includes(r+s.k);});
var isSel=selR===r;
return (
<TouchableOpacity key={r} onPress={function(){if(!isUsed)setSelR(r);}}
disabled={isUsed}
style={[styles.rankBtn,isSel&&styles.rankBtnSel,isUsed&&styles.rankBtnUsed]}>
<Text style={[styles.rankTxt,isSel&&{color:’#0a0a0f’},isUsed&&{color:’#2a2a2a’}]}>{r}</Text>
</TouchableOpacity>
);
})}
</View>
<Text style={styles.pSub}>ENSEIGNE</Text>
<View style={styles.suitRow}>
{suits.map(function(s){
var isUsed=selR?used.includes(selR+s.k):false;
var isSel=selS===s.k;
return (
<TouchableOpacity key={s.k} onPress={function(){if(!isUsed)setSelS(s.k);}}
disabled={isUsed}
style={[styles.suitBtn,isSel&&{borderColor:s.col,backgroundColor:s.col+‘22’},
isUsed&&{opacity:0.2}]}>
<Text style={{color:isUsed?’#333’:s.col,fontSize:26}}>{s.sym}</Text>
</TouchableOpacity>
);
})}
</View>
<View style={styles.pFooter}>
<View style={[styles.previewCard,!(selR&&selS)&&{borderColor:’#2a2a2a’}]}>
{selR&&selS?(
<Text style={{color:SUIT_COLOR[selS],fontWeight:‘900’,fontSize:20}}>
{selR}{SUIT_SYM[selS]}
</Text>
):<Text style={{color:’#333’,fontSize:16}}>?</Text>}
</View>
<TouchableOpacity style={[styles.btnOk,!(selR&&selS)&&{opacity:0.3}]}
onPress={confirm} disabled={!(selR&&selS)}>
<Text style={styles.btnOkTxt}>Confirmer</Text>
</TouchableOpacity>
<TouchableOpacity style={styles.btnNo} onPress={onClose}>
<Text style={styles.btnNoTxt}>Annuler</Text>
</TouchableOpacity>
</View>
</View>
</View>
</Modal>
);
}

// =============================================================
// APP
// =============================================================

export default function App() {
var [hero,setHero]         = useState([null,null]);
var [board,setBoard]       = useState([null,null,null,null,null]);
var [pos,setPos]           = useState(‘BTN’);
var [street,setStreet]     = useState(‘preflop’);
var [pot,setPot]           = useState(1.00);
var [callAmt,setCallAmt]   = useState(0);
var [stack,setStack]       = useState(2.00);
var [nPlayers,setNPlayers] = useState(6);
var [result,setResult]     = useState(null);
var [showResult,setShowResult] = useState(false);
var [pickerTarget,setPickerTarget] = useState(null);
var [history,setHistory]   = useState([]);
var [showHist,setShowHist] = useState(false);

var boardCount = {preflop:0,flop:3,turn:4,river:5};
var numOpponents = nPlayers - 1;
var usedCards = hero.filter(Boolean).concat(board.filter(Boolean));

function selectCard(card) {
if (!pickerTarget) return;
if (pickerTarget.type===‘hero’) {
var n=hero.slice(); n[pickerTarget.idx]=card; setHero(n);
} else {
var n=board.slice(); n[pickerTarget.idx]=card; setBoard(n);
}
setPickerTarget(null);
}

function clearCard(type,idx) {
if (type===‘hero’){var n=hero.slice();n[idx]=null;setHero(n);}
else {var n=board.slice();n[idx]=null;setBoard(n);}
setResult(null);
}

function changeStreet(s) {
setStreet(s);
var needed=boardCount[s];
var nb=board.slice();
for(var i=needed;i<5;i++) nb[i]=null;
setBoard(nb);
setResult(null);
}

function reset() {
setHero([null,null]); setBoard([null,null,null,null,null]);
setPot(1.00); setCallAmt(0); setStack(2.00);
setStreet(‘preflop’); setResult(null); setShowResult(false);
}

function runAnalysis() {
var validHero=hero.filter(Boolean);
if (validHero.length<2) return;
var validBoard=board.slice(0,boardCount[street]).filter(Boolean);
var r=analyze(validHero,validBoard,pot,callAmt,stack,pos,street,numOpponents);
setResult(r);
setShowResult(true);
setHistory(function(prev){
return [{hero:validHero,board:validBoard,pos:pos,street:street,
result:r,time:new Date().toLocaleTimeString(‘fr-FR’,{hour:‘2-digit’,minute:‘2-digit’})}
].concat(prev.slice(0,9));
});
}

var canAnalyze = hero.filter(Boolean).length===2;
var bNeeded = boardCount[street];

// Quick presets pot/stack
var potPresets  = [0.50,1.00,2.00,5.00,10.00];
var callPresets = [0,0.25,0.50,1.00,2.00];
var stackPresets= [1.00,2.00,5.00,10.00,20.00];

return (
<SafeAreaView style={styles.root}>
<StatusBar barStyle="light-content"/>

```
  {/* Header */}
  <View style={styles.hdr}>
    <View>
      <Text style={styles.hdrTitle}>\u2660 POKER ORACLE v2</Text>
      <Text style={styles.hdrSub}>GTO Local \u2022 Sizing \u2022 SPR \u2022 Multiway</Text>
    </View>
    <View style={{flexDirection:'row',gap:8}}>
      <TouchableOpacity style={styles.btnHist} onPress={function(){setShowHist(true);}}>
        <Text style={styles.btnHistTxt}>{history.length||'\u231b'}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.btnReset} onPress={reset}>
        <Text style={styles.btnResetTxt}>Reset</Text>
      </TouchableOpacity>
    </View>
  </View>

  <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>

    {/* Hero cards */}
    <View style={styles.sec}>
      <Text style={styles.secTtl}>\u2665 Ta Main</Text>
      <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
        {[0,1].map(function(i){
          var c=hero[i];
          return (
            <View key={i} style={{position:'relative'}}>
              <PCard rank={c?c[0]:null} suit={c?c[1]:null} size="lg"
                empty={!c}
                onPress={function(){setPickerTarget({type:'hero',idx:i});}}/>
              {c&&<TouchableOpacity style={styles.clearDot}
                onPress={function(){clearCard('hero',i);}}>
                <Text style={styles.clearTxt}>x</Text>
              </TouchableOpacity>}
            </View>
          );
        })}
        <Text style={styles.hint}>
          {hero.filter(Boolean).length===2?'\u2713 Main prete':
            hero.filter(Boolean).length===1?'+ 2e carte':'Tape pour choisir'}
        </Text>
      </View>
    </View>

    {/* Street */}
    <View style={styles.sec}>
      <Text style={styles.secTtl}>\u23f1 Street</Text>
      <View style={styles.row4}>
        {STREETS.map(function(s){
          return (
            <TouchableOpacity key={s} style={[styles.chip,street===s&&styles.chipActive]}
              onPress={function(){changeStreet(s);}}>
              <Text style={[styles.chipTxt,street===s&&styles.chipTxtActive]}>
                {s.charAt(0).toUpperCase()+s.slice(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>

    {/* Board */}
    {bNeeded>0&&(
      <View style={styles.sec}>
        <Text style={styles.secTtl}>\u2663 Board</Text>
        <View style={{flexDirection:'row',gap:7,flexWrap:'wrap'}}>
          {Array(bNeeded).fill(null).map(function(_,i){
            var c=board[i];
            return (
              <View key={i} style={{position:'relative'}}>
                <PCard rank={c?c[0]:null} suit={c?c[1]:null} size="md"
                  empty={!c}
                  onPress={function(){setPickerTarget({type:'board',idx:i});}}/>
                {c&&<TouchableOpacity style={styles.clearDot}
                  onPress={function(){clearCard('board',i);}}>
                  <Text style={styles.clearTxt}>x</Text>
                </TouchableOpacity>}
              </View>
            );
          })}
        </View>
      </View>
    )}

    {/* Position */}
    <View style={styles.sec}>
      <Text style={styles.secTtl}>\ud83c\udfaf Position</Text>
      <View style={styles.row7}>
        {POSITIONS.map(function(p){
          return (
            <TouchableOpacity key={p} style={[styles.chip,pos===p&&styles.chipActive]}
              onPress={function(){setPos(p);setResult(null);}}>
              <Text style={[styles.chipTxt,pos===p&&styles.chipTxtActive]}>{p}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>

    {/* Nombre de joueurs */}
    <View style={styles.sec}>
      <Text style={styles.secTtl}>\ud83d\udc65 Joueurs a la table</Text>
      <View style={styles.row4}>
        {PLAYERS.map(function(n){
          return (
            <TouchableOpacity key={n} style={[styles.chip,nPlayers===n&&styles.chipActive]}
              onPress={function(){setNPlayers(n);setResult(null);}}>
              <Text style={[styles.chipTxt,nPlayers===n&&styles.chipTxtActive]}>{n}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={styles.subHint}>
        {nPlayers-1} adversaire{nPlayers>2?'s':''} \u2022
        {nPlayers>4?' Strategie table pleine active':' Strategie courte table active'}
      </Text>
    </View>

    {/* Pot */}
    <View style={styles.sec}>
      <Text style={styles.secTtl}>\ud83d\udcb0 Pot ($)</Text>
      <View style={styles.presetRow}>
        {potPresets.map(function(v){
          return (
            <TouchableOpacity key={v} style={[styles.preset,pot===v&&styles.presetActive]}
              onPress={function(){setPot(v);}}>
              <Text style={[styles.presetTxt,pot===v&&{color:'#0a0a0f'}]}>${v.toFixed(2)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>

    {/* Mise adverse */}
    <View style={styles.sec}>
      <Text style={styles.secTtl}>\u2757 Mise adverse a suivre ($) — 0 = pas de relance</Text>
      <View style={styles.presetRow}>
        {callPresets.map(function(v){
          return (
            <TouchableOpacity key={v} style={[styles.preset,callAmt===v&&styles.presetActive]}
              onPress={function(){setCallAmt(v);}}>
              <Text style={[styles.presetTxt,callAmt===v&&{color:'#0a0a0f'}]}>${v.toFixed(2)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {callAmt>0&&<Text style={[styles.subHint,{color:'#f0c040'}]}>
        \u26a0\ufe0f Relance adverse detectee : analyse vs relance activee
      </Text>}
    </View>

    {/* Stack */}
    <View style={styles.sec}>
      <Text style={styles.secTtl}>\ud83c\udfae Ton stack ($)</Text>
      <View style={styles.presetRow}>
        {stackPresets.map(function(v){
          return (
            <TouchableOpacity key={v} style={[styles.preset,stack===v&&styles.presetActive]}
              onPress={function(){setStack(v);}}>
              <Text style={[styles.presetTxt,stack===v&&{color:'#0a0a0f'}]}>${v.toFixed(2)}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      {pot>0&&<Text style={styles.subHint}>
        SPR = {calcSPR(stack,pot)} \u2022
        {calcSPR(stack,pot)<1?' Stack tres court - joue pour le tapis':
          calcSPR(stack,pot)<3?' Stack court - commit avec 2 paires+':
          calcSPR(stack,pot)<6?' Stack moyen - commit avec brelan+':
          ' Stack profond - besoin de main tres forte pour tapis'}
      </Text>}
    </View>

    {/* Bouton analyse */}
    <TouchableOpacity style={[styles.btnMain,!canAnalyze&&styles.btnMainOff]}
      onPress={runAnalysis} disabled={!canAnalyze}>
      <Text style={styles.btnMainTxt}>
        {canAnalyze?'\u26a1 ANALYSER MAINTENANT':'Choisis 2 cartes hero'}
      </Text>
    </TouchableOpacity>

    {/* Preview rapide */}
    {result&&(
      <TouchableOpacity style={[styles.quickCard,{borderColor:result.advice.color}]}
        onPress={function(){setShowResult(true);}}>
        <View style={{flex:1}}>
          <Text style={[styles.quickAction,{color:result.advice.color}]}>
            {result.advice.action}
          </Text>
          <Text style={styles.quickHand}>{result.handEval.label}</Text>
          {result.advice.sizing&&typeof result.advice.sizing==='string'&&
            result.advice.sizing.includes('$')&&(
            <Text style={[styles.quickSizing,{color:result.advice.color}]}>
              \ud83d\udcb5 {result.advice.sizing}
            </Text>
          )}
        </View>
        <View style={{alignItems:'flex-end'}}>
          <Text style={[styles.quickEq,{color:result.advice.color}]}>{result.equity}%</Text>
          <Text style={styles.quickEqL}>equite</Text>
          <Text style={{color:'#555',fontSize:10,marginTop:4}}>Voir details \u203a</Text>
        </View>
      </TouchableOpacity>
    )}

    <View style={{height:24}}/>
  </ScrollView>

  {/* Picker */}
  <Picker visible={pickerTarget!==null} onSelect={selectCard}
    onClose={function(){setPickerTarget(null);}} used={usedCards}/>

  {/* Modal analyse */}
  <Modal visible={showResult} animationType="slide" transparent
    onRequestClose={function(){setShowResult(false);}}>
    <View style={styles.mBg}>
      <View style={styles.mBox}>
        <View style={styles.handle}/>
        <TouchableOpacity style={styles.mClose} onPress={function(){setShowResult(false);}}>
          <Text style={styles.mCloseTxt}>X</Text>
        </TouchableOpacity>
        <ScrollView showsVerticalScrollIndicator={false}>
          {result&&(
            <View>
              <Text style={styles.mTitle}>\u2660 Analyse Complete</Text>

              {/* Action */}
              <View style={[styles.advBox,{borderColor:result.advice.color}]}>
                <Text style={styles.advLbl}>
                  {result.vsReraise?'DECISION vs RELANCE ADVERSE':'ACTION RECOMMANDEE'}
                </Text>
                <Badge text={result.advice.action} color={result.advice.color}/>
                {result.advice.sizing&&(
                  <View style={styles.sizBox}>
                    <Text style={styles.sizTxt}>
                      {typeof result.advice.sizing==='string'&&result.advice.sizing.includes('$')
                        ?'\ud83d\udcb5 Mise : '+result.advice.sizing
                        :'\ud83d\udccc Sizing : '+result.advice.sizing}
                    </Text>
                  </View>
                )}
                {result.advice.tips&&result.advice.tips.map(function(t,i){
                  return (
                    <View key={i} style={[styles.tip,{borderLeftColor:result.advice.color}]}>
                      <Text style={styles.tipTxt}>{t}</Text>
                    </View>
                  );
                })}
              </View>

              {/* Force */}
              <View style={styles.msec}>
                <Text style={styles.msecTtl}>\ud83d\udcaa Force</Text>
                <Text style={[styles.handLbl,{color:result.handEval.color}]}>
                  {result.handEval.label}
                </Text>
                <Bar score={result.handEval.score} color={result.handEval.color}/>
                <View style={styles.pillRow}>
                  <Pill label="Score" value={result.handEval.score+'/100'} color={result.handEval.color}/>
                  <Pill label="Equite" value={result.equity+'%'} color={result.advice.color}/>
                  {result.potOdds&&<Pill label="Pot Odds" value={result.potOdds} color="#f0c040"/>}
                  <Pill label="Board" value={result.boardTexture} color="#7ec8ff"/>
                </View>
              </View>

              {/* SPR & All-in */}
              {result.spr&&(
                <View style={styles.msec}>
                  <Text style={styles.msecTtl}>\ud83c\udfb2 SPR & Tapis</Text>
                  <View style={styles.pillRow}>
                    <Pill label="SPR" value={result.spr}
                      color={result.spr<1?'#e84444':result.spr<3?'#f0c040':'#7ec8ff'}/>
                    <Pill label="Situation" value={result.spr<1?'Tres court':result.spr<3?'Court':result.spr<6?'Moyen':'Profond'}
                      color="#c9a84c"/>
                  </View>
                  {result.allInInfo&&(
                    <View style={[styles.tip,{borderLeftColor:result.allInInfo.commit?'#00e5a0':'#e84444'}]}>
                      <Text style={{color:result.allInInfo.commit?'#00e5a0':'#e84444',fontWeight:'700',fontSize:12}}>
                        {result.allInInfo.commit?'\u2705 COMMIT JUSTIFIE':'\u274c PAS DE TAPIS ICI'}
                      </Text>
                      <Text style={styles.tipTxt}>{result.allInInfo.reason}</Text>
                    </View>
                  )}
                </View>
              )}

              {/* Draws */}
              {result.draws&&result.draws.length>0&&(
                <View style={styles.msec}>
                  <Text style={styles.msecTtl}>\ud83c\udfaf Draws ({result.outs} outs)</Text>
                  {result.draws.map(function(d,i){
                    return (
                      <View key={i} style={styles.drawBadge}>
                        <Text style={styles.drawTxt}>{d}</Text>
                      </View>
                    );
                  })}
                </View>
              )}

              {/* Contexte */}
              <View style={styles.msec}>
                <Text style={styles.msecTtl}>\ud83d\udccd Contexte</Text>
                <View style={styles.pillRow}>
                  <Pill label="Position" value={pos} color="#c9a84c"/>
                  <Pill label="Joueurs" value={nPlayers+'J'} color="#7ec8ff"/>
                  <Pill label="Pot" value={'$'+pot.toFixed(2)} color="#00e5a0"/>
                  <Pill label="Stack" value={'$'+stack.toFixed(2)} color="#f0c040"/>
                </View>
                {nPlayers>4&&(
                  <View style={[styles.tip,{borderLeftColor:'#7ec8ff',marginTop:8}]}>
                    <Text style={styles.tipTxt}>
                      Table pleine ({nPlayers} joueurs) : ranges plus tight,
                      bluff moins efficace, value bet plus large
                    </Text>
                  </View>
                )}
              </View>

              {/* Erreur */}
              {result.mistake&&(
                <View style={styles.alertBox}>
                  <Text style={styles.alertTtl}>\u26a0\ufe0f Erreur detectee</Text>
                  <Text style={styles.alertTxt}>{result.mistake}</Text>
                </View>
              )}

              <TouchableOpacity style={[styles.btnMain,{marginTop:8,marginBottom:32}]}
                onPress={function(){setShowResult(false);}}>
                <Text style={styles.btnMainTxt}>\u2b05 Retour</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  </Modal>

  {/* Historique */}
  <Modal visible={showHist} animationType="slide" transparent
    onRequestClose={function(){setShowHist(false);}}>
    <View style={styles.mBg}>
      <View style={styles.mBox}>
        <View style={styles.handle}/>
        <TouchableOpacity style={styles.mClose} onPress={function(){setShowHist(false);}}>
          <Text style={styles.mCloseTxt}>X</Text>
        </TouchableOpacity>
        <Text style={styles.mTitle}>\ud83d\udcdc Historique</Text>
        <ScrollView showsVerticalScrollIndicator={false}>
          {history.length===0&&<Text style={styles.emptyTxt}>Aucune main encore</Text>}
          {history.map(function(h,i){
            return (
              <View key={i} style={[styles.histRow,{borderLeftColor:h.result.advice.color}]}>
                <View style={{flexDirection:'row',gap:4,flexWrap:'wrap',marginBottom:4}}>
                  {h.hero.map(function(c,j){
                    return (
                      <View key={j} style={styles.histCard}>
                        <Text style={{color:SUIT_COLOR[c[1]],fontWeight:'900',fontSize:13}}>
                          {c[0]}{SUIT_SYM[c[1]]}
                        </Text>
                      </View>
                    );
                  })}
                  {h.board.length>0&&<Text style={{color:'#444',fontSize:12}}> | </Text>}
                  {h.board.map(function(c,j){
                    return (
                      <View key={j} style={[styles.histCard,{borderColor:'#7ec8ff33',backgroundColor:'rgba(126,200,255,0.07)'}]}>
                        <Text style={{color:SUIT_COLOR[c[1]],fontSize:12}}>
                          {c[0]}{SUIT_SYM[c[1]]}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <View style={{flexDirection:'row',justifyContent:'space-between'}}>
                  <Text style={{color:h.result.advice.color,fontWeight:'800',fontSize:13}}>
                    {h.result.advice.action}
                  </Text>
                  <Text style={{color:'#555',fontSize:10}}>
                    {h.pos} \u2022 {h.street} \u2022 {h.time}
                  </Text>
                </View>
              </View>
            );
          })}
          <View style={{height:30}}/>
        </ScrollView>
      </View>
    </View>
  </Modal>
</SafeAreaView>
```

);
}

// =============================================================
// STYLES
// =============================================================

var styles = StyleSheet.create({
root:    {flex:1,backgroundColor:’#0a0a0f’},
hdr:     {flexDirection:‘row’,justifyContent:‘space-between’,alignItems:‘center’,
paddingHorizontal:16,paddingVertical:12,
borderBottomWidth:1,borderBottomColor:‘rgba(201,168,76,0.18)’,
backgroundColor:‘rgba(10,10,15,0.98)’},
hdrTitle:{color:’#c9a84c’,fontSize:17,fontWeight:‘900’,letterSpacing:2},
hdrSub:  {color:’#444’,fontSize:9,letterSpacing:1,marginTop:1},
btnHist: {width:34,height:34,borderRadius:17,backgroundColor:‘rgba(201,168,76,0.1)’,
borderWidth:1,borderColor:‘rgba(201,168,76,0.3)’,alignItems:‘center’,justifyContent:‘center’},
btnHistTxt:{color:’#c9a84c’,fontSize:12,fontWeight:‘700’},
btnReset:{paddingHorizontal:10,paddingVertical:7,borderRadius:7,
backgroundColor:‘rgba(232,68,68,0.08)’,borderWidth:1,borderColor:‘rgba(232,68,68,0.25)’},
btnResetTxt:{color:’#e84444’,fontSize:11,fontWeight:‘700’},

scroll:  {padding:14,gap:10},
sec:     {backgroundColor:‘rgba(255,255,255,0.02)’,borderWidth:1,
borderColor:‘rgba(201,168,76,0.1)’,borderRadius:13,padding:13},
secTtl:  {color:’#c9a84c’,fontSize:11,fontWeight:‘700’,letterSpacing:1.5,marginBottom:10},

card:    {backgroundColor:’#f5f0e8’,borderWidth:1.5,borderColor:’#c9a84c’,
alignItems:‘center’,justifyContent:‘center’,
shadowColor:’#c9a84c’,shadowOpacity:0.25,shadowRadius:5},
cardEmpty:{backgroundColor:‘rgba(255,255,255,0.03)’,borderColor:‘rgba(201,168,76,0.25)’,
borderStyle:‘dashed’},
clearDot:{position:‘absolute’,top:-5,right:-5,width:16,height:16,borderRadius:8,
backgroundColor:’#e84444’,alignItems:‘center’,justifyContent:‘center’},
clearTxt:{color:’#fff’,fontSize:8,fontWeight:‘900’},
hint:    {color:’#555’,fontSize:12,flex:1,paddingLeft:10},
subHint: {color:’#666’,fontSize:10,marginTop:6,lineHeight:14},

row4:    {flexDirection:‘row’,gap:6},
row7:    {flexDirection:‘row’,flexWrap:‘wrap’,gap:6},
chip:    {paddingHorizontal:12,paddingVertical:8,borderRadius:8,
backgroundColor:‘rgba(255,255,255,0.04)’,
borderWidth:1,borderColor:‘rgba(255,255,255,0.07)’},
chipActive:{backgroundColor:’#c9a84c’,borderColor:’#c9a84c’},
chipTxt: {color:’#555’,fontSize:12,fontWeight:‘600’},
chipTxtActive:{color:’#0a0a0f’,fontWeight:‘900’},

presetRow:{flexDirection:‘row’,gap:6,flexWrap:‘wrap’},
preset:  {paddingHorizontal:10,paddingVertical:8,borderRadius:7,
backgroundColor:‘rgba(255,255,255,0.04)’,
borderWidth:1,borderColor:‘rgba(255,255,255,0.07)’,minWidth:50,alignItems:‘center’},
presetActive:{backgroundColor:’#c9a84c’,borderColor:’#c9a84c’},
presetTxt:{color:’#777’,fontSize:12,fontWeight:‘700’},

btnMain: {backgroundColor:’#c9a84c’,borderRadius:13,paddingVertical:17,alignItems:‘center’,
shadowColor:’#c9a84c’,shadowOpacity:0.3,shadowRadius:10},
btnMainOff:{backgroundColor:’#1e1e10’,shadowOpacity:0},
btnMainTxt:{color:’#0a0a0f’,fontWeight:‘900’,fontSize:16,letterSpacing:1},

quickCard:{flexDirection:‘row’,alignItems:‘center’,borderWidth:1.5,borderRadius:12,
padding:13,backgroundColor:‘rgba(255,255,255,0.02)’,gap:10},
quickAction:{fontSize:18,fontWeight:‘900’,letterSpacing:2,marginBottom:2},
quickHand:{color:’#a09080’,fontSize:11},
quickSizing:{fontSize:12,fontWeight:‘700’,marginTop:3},
quickEq:  {fontSize:20,fontWeight:‘900’},
quickEqL: {color:’#555’,fontSize:10},

// Picker
pBg:   {flex:1,backgroundColor:‘rgba(0,0,0,0.72)’,justifyContent:‘flex-end’},
pBox:  {backgroundColor:’#0e0e14’,borderTopLeftRadius:22,borderTopRightRadius:22,
padding:18,borderTopWidth:1,borderColor:‘rgba(201,168,76,0.2)’},
pTitle:{color:’#c9a84c’,fontSize:15,fontWeight:‘900’,textAlign:‘center’,marginBottom:18},
pSub:  {color:’#555’,fontSize:9,letterSpacing:2,marginBottom:7},
rankGrid:{flexDirection:‘row’,flexWrap:‘wrap’,gap:5,marginBottom:14},
rankBtn:{width:(SW-36-60)/13,minWidth:28,paddingVertical:9,borderRadius:7,
backgroundColor:‘rgba(255,255,255,0.05)’,borderWidth:1,
borderColor:‘rgba(255,255,255,0.09)’,alignItems:‘center’},
rankBtnSel:{backgroundColor:’#c9a84c’,borderColor:’#c9a84c’},
rankBtnUsed:{backgroundColor:‘rgba(0,0,0,0.3)’,borderColor:‘rgba(255,255,255,0.03)’},
rankTxt:{color:’#e8e0d0’,fontWeight:‘800’,fontSize:12},
suitRow:{flexDirection:‘row’,gap:7,marginBottom:14},
suitBtn:{flex:1,paddingVertical:12,borderRadius:10,
backgroundColor:‘rgba(255,255,255,0.04)’,
borderWidth:1.5,borderColor:‘rgba(255,255,255,0.1)’,alignItems:‘center’},
pFooter:{flexDirection:‘row’,alignItems:‘center’,gap:8},
previewCard:{width:50,height:68,borderRadius:7,backgroundColor:’#f5f0e8’,
borderWidth:1.5,borderColor:’#c9a84c’,alignItems:‘center’,justifyContent:‘center’},
btnOk:  {flex:1,backgroundColor:’#c9a84c’,borderRadius:9,paddingVertical:13,alignItems:‘center’},
btnOkTxt:{color:’#0a0a0f’,fontWeight:‘900’,fontSize:14},
btnNo:  {flex:0.55,backgroundColor:‘rgba(255,255,255,0.04)’,borderWidth:1,
borderColor:‘rgba(255,255,255,0.1)’,borderRadius:9,paddingVertical:13,alignItems:‘center’},
btnNoTxt:{color:’#777’,fontSize:13},

// Modal
mBg:   {flex:1,justifyContent:‘flex-end’,backgroundColor:‘rgba(0,0,0,0.6)’},
mBox:  {backgroundColor:’#0e0e14’,borderTopLeftRadius:22,borderTopRightRadius:22,
paddingHorizontal:18,paddingTop:10,maxHeight:SH*0.91,
borderTopWidth:1,borderColor:‘rgba(201,168,76,0.18)’},
handle:{width:38,height:4,backgroundColor:‘rgba(255,255,255,0.12)’,
borderRadius:2,alignSelf:‘center’,marginBottom:14},
mClose:{position:‘absolute’,top:14,right:18,width:30,height:30,borderRadius:15,
backgroundColor:‘rgba(255,255,255,0.06)’,alignItems:‘center’,justifyContent:‘center’},
mCloseTxt:{color:’#666’,fontSize:12,fontWeight:‘700’},
mTitle:{color:’#c9a84c’,fontSize:17,fontWeight:‘900’,letterSpacing:2,
textAlign:‘center’,marginBottom:16},

advBox:{borderWidth:1.5,borderRadius:13,padding:15,marginBottom:11,gap:9},
advLbl:{color:’#a09080’,fontSize:9,letterSpacing:2},
badge: {borderWidth:2,borderRadius:7,paddingVertical:9,paddingHorizontal:18,alignSelf:‘center’},
badgeText:{fontWeight:‘900’,fontSize:20,letterSpacing:3},
sizBox:{backgroundColor:‘rgba(255,255,255,0.06)’,borderRadius:6,
paddingVertical:6,paddingHorizontal:11,alignSelf:‘flex-start’},
sizTxt:{color:’#c9a84c’,fontSize:13,fontWeight:‘700’},
tip:   {borderLeftWidth:2,paddingLeft:9,paddingVertical:5,borderRadius:3},
tipTxt:{color:’#c0b090’,fontSize:12,lineHeight:17},

msec:  {backgroundColor:‘rgba(255,255,255,0.02)’,borderWidth:1,
borderColor:‘rgba(201,168,76,0.09)’,borderRadius:11,padding:13,marginBottom:9},
msecTtl:{color:’#c9a84c’,fontSize:10,fontWeight:‘700’,letterSpacing:1.5,marginBottom:9},
handLbl:{fontSize:17,fontWeight:‘800’,textAlign:‘center’,marginBottom:9},
barBg: {height:8,backgroundColor:‘rgba(255,255,255,0.05)’,borderRadius:4,
overflow:‘hidden’,marginBottom:7},
barFill:{height:‘100%’,borderRadius:4},
pillRow:{flexDirection:‘row’,flexWrap:‘wrap’,gap:5,marginTop:3},
pill:  {flex:1,minWidth:65,backgroundColor:‘rgba(255,255,255,0.03)’,
borderRadius:7,padding:9,alignItems:‘center’,
borderWidth:1,borderColor:‘rgba(255,255,255,0.06)’},
pillV: {fontWeight:‘800’,fontSize:12,marginBottom:1},
pillL: {color:’#444’,fontSize:9},

drawBadge:{backgroundColor:‘rgba(240,192,64,0.09)’,borderWidth:1,
borderColor:’#f0c04035’,borderRadius:7,paddingVertical:7,
paddingHorizontal:11,marginBottom:5},
drawTxt:{color:’#f0c040’,fontSize:12,fontWeight:‘600’},

alertBox:{borderWidth:1,borderColor:’#e84444’,
backgroundColor:‘rgba(232,68,68,0.07)’,borderRadius:10,padding:12,marginBottom:9},
alertTtl:{color:’#e84444’,fontWeight:‘800’,fontSize:12,marginBottom:4},
alertTxt:{color:’#a09080’,fontSize:12,lineHeight:17},

histRow:{borderLeftWidth:3,paddingLeft:11,paddingVertical:9,
borderBottomWidth:1,borderBottomColor:‘rgba(255,255,255,0.04)’,marginBottom:3},
histCard:{backgroundColor:‘rgba(245,240,232,0.08)’,borderWidth:1,
borderColor:‘rgba(201,168,76,0.18)’,borderRadius:4,paddingHorizontal:5,paddingVertical:2},
emptyTxt:{color:’#333’,fontSize:14,textAlign:‘center’,padding:28},
});
