//#####################################################################################################################|
//=====================================================================================================================|
/*	
	This project features a holdem heads-up hand-vs-hand equity-calculator.
	
	The cards and card-combinations are int32 bit-patterns that are used to build the data and find matches. The 
	program creates some data which consists of all the different rank-combinations created in order from low to high,
	and ranked as such. Where possible (5 unique ranks), it uses the rank-bitpattern as an array index to find the 
	ranking for a card combo. In the other situations (paired hands), it uses a prime-product as the data-key of a map
	to get the ranking.
*/	
//=====================================================================================================================|
	//=================================================================================================================|	
	
	const Ranks = '23456789TJQKA';
	const Suits = 'shcd';

	// Each prime is associated with a rank 2...A.
	const Primes = new Uint8Array([2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41]);

	//--
	// rank:Int. The 2 rank-bytes of a card.
	// returns:Int: The prime associated with that rank.
	const getPrime = (rank) => {
		let i = 0; for (let r=0b1; r<rank; r<<=1) i++;
		return Primes[i];
	};

	// Storage for the data:
	const Rankings_offsuit_unpaired = new Uint16Array(7937);
	const Rankings_flush = new Uint16Array(7937);
	const Rankings_paired = new Map();
	

	//=================================================================================================================|
	
	/**
	 * Card constructor. 
	 * A card is represented by an int32 in which the rank and the suit are denoted by a bit pattern (13 bits and 
	 * 4 bits respectively), and a prime representing the rank (7 bits) is added in the last byte.
	 * 
	 * 	0b00011111_11111111_00001111_01111111
	 * 	  XXXRRRRR_RRRRRRRR_XXXXSSSS_XPPPPPPP	
	 * 	     AKQJT 98765432     dchs   2-41
	 * 
	 * X = unused bit.
	 * R = rank bitpattern.
	 * S = suit bitpattern.
	 * P = prime 2-41.
	 * 
	 * (In the 4 unused bits of the second byte a rank-value 2-14 could be added as well if needed).
	 * 
	 * Prime-products of cards are unique and the same number cannot be obtained by multiplying the primes of a set of
	 * cards with different ranks, and they are used as unique data-keys.
	 */ 	
	//--
	// Rs:String, eg: 'As'.
	function Card (Rs) {
		const i = Ranks.indexOf(Rs[0]);
		return ((0b1 << i) << 16) | ((0b1 << Suits.indexOf(Rs[1])) << 8) | Primes[i];
	}
	
	const parseCard = (card) => {
		let ri = 0, si = 0;
		for (let r=0b1; r<(card & 0b11111_11111111_00000000_00000000) >>16 ; r<<=1) ri++;
		for (let s=0b1; s<(card & 0b11111_00000000) >> 8; s<<=1) si++;
		return (Ranks[ri]+Suits[si]);
	}
	
	//-----------------------------------------------------------------------------------------------------------------|

	/**
	 * Deck constructor.
	 * Creates an Uint32Array with 52 cards minus the to be excluded cards. The cards are sorted by rank first and by 
	 * suit second, and from low to high ranks.
	 * -
	 * exclude:[Int]. Optional.
	 * returns:Uint32Array[Int].
	 */ 
	function Deck (exclude=[]) {
		const deck = new Uint32Array(52-exclude.length);
		let i = 0;
		for (const rank of Ranks) {
			for (const suit of Suits) {
				const card = Card(rank+suit);
				if (!exclude.includes(card)) {
					deck[i++] = card;	
				}
			}
		}
		return deck;
	}

	//=================================================================================================================|


	//--
	// Populates the rankings data in RANKINGS_OFFSUIT_UNIQUE, Rankings_flush and Rankings_paired. Creates all the
	// possible 5-card rank-bitpatterns from low to high poker-hand ranking and connects the rankings to the 
	// bitpatterns. RANKINGS_OFFSUIT_UNIQUE and Rankings_flush are arrays for all 5-card rank-combos that do not pair. 
	// The arrays use the unique bitpattern of the ranks of a combo as an index to the ranking for that hand.
	// Rankings_paired is a map with the unique prime product of the ranks of the combo as a data-key leading to the 
	// ranking for that combo.
	//-
	// Holdem has 10 classes of hands, 9 if you count the royal flushes as straight flushes. These are the amount of
	// possible rank-combinations there are for each class:
	//
	//  Hand:           # Rank combos:  Stored in:					Under index/key:
	//  -----           ---------		----------					----------------			
	// 	High cards: 	1277 combos 	RANKINGS_OFFSUIT_UNIQUE		bit-patten of ranks as index
	//  One pair: 		2860 combos 	Rankings_paired 			prime-product of ranks as key
	//	Two pair: 		858 combos 		Rankings_paired 			prime-product of ranks as key
	//  Trips: 			858 combos  	Rankings_paired 			prime-product of ranks as key
	//  Straight: 		10 combos 		RANKINGS_OFFSUIT_UNIQUE		bit-patten of ranks as index
	//	Flush: 			1277 combos     Rankings_flush				bit-patten of ranks as index
	//  Full house: 	156 combos  	Rankings_paired 			prime-product of ranks as key
	//  Quads: 			156 combos 		Rankings_paired 			prime-product of ranks as key
	//  Straight flush: 10 combos       Rankings_flush				bit-patten of ranks as index
	//
	//  Total: 			7462 rank-combos	
	//-	
	console.time('create data');
	(() => {
		// The ranking, updated throughout this function. Rank-combos are created in order from low to high poker-hand
		// ranking, so we just increase the ranking for each combo by 1:
		let ranking = 0;
		//
		// Straights are ranked further down, but we need them to exclude them from the highcard hands. Together, these
		// classes contain all the combos with 5 unique ranks.
		const straights = (() => {
			const straights = [0b10000_00001111];
			for (let s=0b11111; s<0b100000_00000000; s<<=1) straights.push(s);
			return straights;
		})();
		//
		// Highcard combos (1277):
		for (let c5=0b10000; c5<0b100000_00000000; c5<<=1) {
			for (let c4=0b1000; c4<c5; c4<<=1) {
				for (let c3=0b100; c3<c4; c3<<=1) {
					for (let c2=0b10; c2<c3; c2<<=1) {
						for (let c1=0b1; c1<c2; c1<<=1) {
							const combo = c1|c2|c3|c4|c5;
							if (!straights.includes(combo)) {
								Rankings_offsuit_unpaired[combo] = ++ranking;
							}
						}
					}
				}
			}
		}		
		//
		// One pair combos (2860):
		for (let p=0b1; p<0b100000_00000000; p<<=1) {
			for (let c3=0b100; c3<0b100000_00000000; c3<<=1) {
				if (c3 !== p) for (let c2=0b10; c2<c3; c2<<=1) {
					if (c2 !== p) for (let c1=0b1; c1<c2; c1<<=1) {
						if (c1 !== p) {
							Rankings_paired.set(
								getPrime(c1) * getPrime(c2) * getPrime(c3) * getPrime(p) * getPrime(p),
								++ranking
							);
						}
					}
				}
			}
		}		
		//
		// Two pair combos (858):
		for (let p2=0b10; p2<0b100000_00000000; p2<<=1) {
			for (let p1=0b1; p1<p2; p1<<=1) {
				for (let c1=0b1; c1<0b100000_00000000; c1<<=1) {
					if (c1 !== p1 && c1 !== p2) {
						Rankings_paired.set(
							getPrime(c1) * getPrime(p1) * getPrime(p1) * getPrime(p2) * getPrime(p2),
							++ranking
						);
					}
				}
			}			
		}		
		//
		// Trips combos (858):
		for (let t=0b1; t<0b100000_00000000; t<<=1) {
			for (let c2=0b10; c2<0b100000_00000000; c2<<=1) {
				if (c2 !== t) for (let c1=0b1; c1<c2; c1<<=1) {
					if (c1 !== t) {
						Rankings_paired.set(
							getPrime(c1) * getPrime(c2) * getPrime(t) * getPrime(t) * getPrime(t),
							++ranking
						);
					}
				}
			}
		}		
		//
		// Straight combos:
		for (const straight of straights) Rankings_offsuit_unpaired[straight] = ++ranking;		
		//
		// Flush combos (1277) (no straights):
		for (let c5=0b10000; c5<0b100000_00000000; c5<<=1) {
			for (let c4=0b1000; c4<c5; c4<<=1) {
				for (let c3=0b100; c3<c4; c3<<=1) {
					for (let c2=0b10; c2<c3; c2<<=1) {
						for (let c1=0b1; c1<c2; c1<<=1) {
							const combo = c1|c2|c3|c4|c5;
							if (!straights.includes(combo)) {
								Rankings_flush[combo] = ++ranking;
							}
						}
					}
				}
			}
		}		
		//
		// Full house combos (156):
		for (let t=0b1; t<0b100000_00000000; t<<=1) {
			for (let p=0b1; p<0b100000_00000000; p<<=1) {
				if (p !== t) {
					Rankings_paired.set(
						getPrime(p) * getPrime(p) * getPrime(t) * getPrime(t) * getPrime(t),
						++ranking
					);
				}
			}			
		}		
		//
		// Quads combos:
		for (let q=0b1; q<0b100000_00000000; q<<=1) {
			for (let c1=0b1; c1<0b100000_00000000; c1<<=1) {
				if (c1 !== q) {
					Rankings_paired.set(
						getPrime(c1) * getPrime(q) * getPrime(q) * getPrime(q) * getPrime(q),
						++ranking
					);
				}
			}			
		}		
		//
		// Straight flush & royal flush combos:
		for (const straight of straights) Rankings_flush[straight] = ++ranking;				
		//
	})();
	console.timeEnd('create data');
	
	//=================================================================================================================|
	
	//--
	// Evaluates a 5-card pokerhand and returns it's ranking.
	//-
	// returns:Int.
	const evaluate5 = (c1, c2, c3, c4, c5) => {
		const combo = c1|c2|c3|c4|c5;
		const ranks = (combo & (0b11111_11111111 << 16)) >> 16;
		// Count the rank-bits:
		let r = ranks, count = 1; while (r &= r-1) count++;
		if (count === 5) {
			// Count the suit-bits:
			let s = (combo & 0b1111_00000000) >> 8, count=1;
			while (s &= s-1) count++;
			// Retrieve the ranking with the rank-bitpattern:
			if (count === 1) return Rankings_flush[ranks];
			else return Rankings_offsuit_unpaired[ranks];
		} else {
			// Retrieve the ranking with the productt of the primes associated with the ranks:
			return Rankings_paired.get(
				(c1 & 0b1111111) * (c2 & 0b1111111) * (c3 & 0b1111111) * (c4 & 0b1111111) * (c5 & 0b1111111)
			);
		}
	}


	//--
	// Evaluates a 7-card pokerhand and returns the ranking of the best 5-card combo that can be made with the 7 cards.
	const evaluate7 = (c1, c2, c3, c4, c5, c6, c7) => {
		// winner-ranking:
		let w = 0,
		// 'Manually' (for speed) get the ranking for all 21 5-card combos:
		r = evaluate5(c1, c2, c3, c4, c5); if (r > w) w = r;
		r = evaluate5(c1, c2, c3, c4, c6); if (r > w) w = r;
		r = evaluate5(c1, c2, c3, c5, c6); if (r > w) w = r;
		r = evaluate5(c1, c2, c4, c5, c6); if (r > w) w = r;
		r = evaluate5(c1, c3, c4, c5, c6); if (r > w) w = r;
		r = evaluate5(c2, c3, c4, c5, c6); if (r > w) w = r;
		r = evaluate5(c1, c2, c3, c4, c7); if (r > w) w = r;
		r = evaluate5(c1, c2, c3, c5, c7); if (r > w) w = r;
		r = evaluate5(c1, c2, c4, c5, c7); if (r > w) w = r;
		r = evaluate5(c1, c3, c4, c5, c7); if (r > w) w = r;
		r = evaluate5(c2, c3, c4, c5, c7); if (r > w) w = r;
		r = evaluate5(c1, c2, c3, c6, c7); if (r > w) w = r;
		r = evaluate5(c1, c2, c4, c6, c7); if (r > w) w = r;
		r = evaluate5(c1, c3, c4, c6, c7); if (r > w) w = r;
		r = evaluate5(c2, c3, c4, c6, c7); if (r > w) w = r;
		r = evaluate5(c1, c2, c5, c6, c7); if (r > w) w = r;
		r = evaluate5(c1, c3, c5, c6, c7); if (r > w) w = r;
		r = evaluate5(c2, c3, c5, c6, c7); if (r > w) w = r;
		r = evaluate5(c1, c4, c5, c6, c7); if (r > w) w = r;
		r = evaluate5(c2, c4, c5, c6, c7); if (r > w) w = r;
		r = evaluate5(c3, c4, c5, c6, c7); if (r > w) w = r;
		return w;		
	}
	
	//-----------------------------------------------------------------------------------------------------------------|

	//-- 
	// Creates all possible boards and determines the hand-rankings for both players' holecards.
	//-
	// returns: {
	//  boards:Int,
	// 	hand1: {
	//		win:Int,
	// 		tie:Int,
	// 	}
	// 	hand2 {
	//		win:Int,
	// 		tie:Int,
	// 	}
	// }
	const runAllBoards = (hand1, hand2, board=[]) => {
		const result = {
			boards : 0,
			hand1 : { win:0, tie:0 },
			hand2 : { win:0, tie:0 }
		};
		//
		const dead = [...hand1, ...hand2, ...board];
		const deck = Deck(dead);
		//
		const evaluate = (b) => {
			const hand1Ranking = evaluate7(...hand1, ...b);
			const hand2Ranking = evaluate7(...hand2, ...b);
			if (hand1Ranking > hand2Ranking) {
				result.hand1.win += 1;
			} else if (hand2Ranking > hand1Ranking) {
				result.hand2.win += 1;
			} else {
				result.hand1.tie += 1;
				result.hand2.tie += 1;
			}
			result.boards += 1;
		}
		//
		const d = dead.length;
		const b = board.length;
		for (let c1=0; c1<52-d; c1++) {
			if (b === 4) { 
				evaluate([...board, deck[c1]]); 
			} else {
				for (let c2=c1+1; c2<52-d; c2++) {	
					if (b === 3) { 
						evaluate([...board, deck[c1], deck[c2]]);
					} else  if (!b) {
						for (let c3=c2+1; c3<52-d; c3++) {	
							for (let c4=c3+1; c4<52-d; c4++) {	
								for (let c5=c4+1; c5<52-d; c5++) {	
									evaluate([deck[c1], deck[c2], deck[c3], deck[c4], deck[c5]]);
								}
							}
						}
					}
				}
			}
		}
		//
		return result;
	}	


	//=================================================================================================================|

	//--
    // n:Number.
    // d:Int. Number of decimals to round to. Optional. Default is to round to an integer.
    const round = function (n, d=0) {
        const m = 10 ** d;
        return (Math.round(n*m)/m);
    }


	//--
	// Calculates the equity, win%, and tie% for both hands vs each other.
	//-
	// hands1/hand2:String, eg: 'AsKs'.
	// board:[String]. Optional board cards.
	// decimals:Int. Optional. Amount of decimals to use for the returned result.
	// returns: {
	// 	boards:Int,
	// 	hand1: {
	//		hand:String
	// 		win:Int,
	//		tie:Int,	
	// 		winPerc:Float
	//		tiePerc:Float
	//  	equity:Float
	// 	},
	// 	hand2: {
	//		hand:String
	// 		win:Int,
	//		tie:Int,	
	// 		winPerc:Float
	//		tiePerc:Float
	//  	equity:Float
	// 	},
	// }
	const calcEquity = (hand1, hand2, board=[], decimals=2) => {
		// Convert strings to cards:
		const hand1b = [Card(hand1.substring(0,2)), Card(hand1.substring(2,4))];
		const hand2b = [Card(hand2.substring(0,2)), Card(hand2.substring(2,4))];
		board = board.map((c) => Card(c));
		//
		// Run the hands vs each other:
		const result = runAllBoards(hand1b, hand2b, board);
		//
		result.hand1.hand = hand1;
		result.hand2.hand = hand2;
		//
		// Calculate and add the percentages to the result's hands:		
		result.hand1.winPerc = round(result.hand1.win*100/result.boards, decimals);
		result.hand1.tiePerc = round(result.hand1.tie*100/result.boards, decimals);
		result.hand1.equity = round((result.hand1.win + result.hand1.tie/2)*100/result.boards, decimals);
		result.hand2.winPerc = round(result.hand2.win*100/result.boards, decimals);
		result.hand2.tiePerc = round(result.hand2.tie*100/result.boards, decimals);
		result.hand2.equity = round((result.hand2.win + result.hand2.tie/2)*100/result.boards, decimals);
		//
		return result;
	}

	
	//=================================================================================================================|
//=====================================================================================================================|
export {      
	calcEquity
};
//=====================================================================================================================|
//#####################################################################################################################|
