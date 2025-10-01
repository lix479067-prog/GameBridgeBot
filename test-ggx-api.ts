import { getOrRefreshToken } from './src/mastra/tools/tokenManager';
import 'dotenv/config';

const PROXY_URL = process.env.GAME_PROXY_URL;

async function testGGXAPI() {
  console.log('🧪 开始测试 GGX API...\n');

  try {
    // 1. 获取 Token
    console.log('1️⃣ 获取 Token...');
    const token = await getOrRefreshToken({
      info: (msg: string, data?: any) => console.log(`   [INFO] ${msg}`, data || ''),
      error: (msg: string, data?: any) => console.error(`   [ERROR] ${msg}`, data || ''),
      warn: (msg: string, data?: any) => console.warn(`   [WARN] ${msg}`, data || ''),
    } as any);
    console.log(`   ✅ Token 获取成功: ${token.substring(0, 20)}...\n`);

    // 2. 测试获取供应商列表
    console.log('2️⃣ 测试获取供应商列表...');
    const vendorsResponse = await fetch(`${PROXY_URL}/api/v2/vendors/list`, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
    });

    if (!vendorsResponse.ok) {
      const error = await vendorsResponse.text();
      console.error(`   ❌ 获取供应商失败: ${error}\n`);
    } else {
      const vendorsData = await vendorsResponse.json();
      console.log(`   ✅ 供应商列表获取成功:`);
      console.log(`   找到 ${vendorsData.message?.length || 0} 个供应商`);
      if (vendorsData.message?.[0]) {
        console.log(`   示例供应商:`, vendorsData.message[0]);
      }
      console.log('');

      // 3. 测试获取游戏列表（使用第一个供应商）
      if (vendorsData.message?.[0]) {
        const vendorCode = vendorsData.message[0].vendorCode;
        console.log(`3️⃣ 测试获取游戏列表 (供应商: ${vendorCode})...`);
        
        const gamesResponse = await fetch(`${PROXY_URL}/api/v2/games/list`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`,
          },
          body: JSON.stringify({
            vendorCode: vendorCode,
            language: 'en',
          }),
        });

        if (!gamesResponse.ok) {
          const error = await gamesResponse.text();
          console.error(`   ❌ 获取游戏列表失败: ${error}\n`);
        } else {
          const gamesData = await gamesResponse.json();
          console.log(`   ✅ 游戏列表获取成功:`);
          console.log(`   找到 ${gamesData.message?.length || 0} 个游戏`);
          if (gamesData.message?.[0]) {
            console.log(`   示例游戏:`, {
              name: gamesData.message[0].gameName,
              code: gamesData.message[0].gameCode,
              vendor: gamesData.message[0].vendorCode,
            });
          }
          console.log('');

          // 4. 测试启动游戏
          if (gamesData.message?.[0]) {
            const game = gamesData.message[0];
            const testUserCode = `test_user_${Date.now()}`;
            
            console.log(`4️⃣ 测试创建用户和启动游戏...`);
            console.log(`   用户代码: ${testUserCode}`);
            
            // 创建用户
            const createUserResponse = await fetch(`${PROXY_URL}/api/v2/user/create`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`,
              },
              body: JSON.stringify({ userCode: testUserCode }),
            });

            if (!createUserResponse.ok) {
              const error = await createUserResponse.text();
              console.error(`   ❌ 创建用户失败: ${error}\n`);
            } else {
              console.log(`   ✅ 用户创建成功`);

              // 充值500积分
              const depositResponse = await fetch(`${PROXY_URL}/api/v2/user/deposit`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'Authorization': `Bearer ${token}`,
                },
                body: JSON.stringify({
                  userCode: testUserCode,
                  balance: 500,
                  orderNo: `deposit_${Date.now()}`,
                }),
              });

              if (!depositResponse.ok) {
                const error = await depositResponse.text();
                console.error(`   ❌ 充值失败: ${error}\n`);
              } else {
                const depositData = await depositResponse.json();
                console.log(`   ✅ 充值成功，余额: ${depositData.message}`);

                // 启动游戏
                const launchResponse = await fetch(`${PROXY_URL}/api/v2/game/launch-url`, {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                  },
                  body: JSON.stringify({
                    vendorCode: game.vendorCode,
                    gameCode: game.gameCode,
                    userCode: testUserCode,
                    language: 'en',
                    lobbyUrl: '',
                    theme: 1,
                  }),
                });

                if (!launchResponse.ok) {
                  const error = await launchResponse.text();
                  console.error(`   ❌ 启动游戏失败: ${error}\n`);
                } else {
                  const launchData = await launchResponse.json();
                  console.log(`   ✅ 游戏启动成功！`);
                  console.log(`   🎮 游戏链接: ${launchData.message}`);
                  console.log('');
                }
              }
            }
          }
        }
      }
    }

    console.log('✅ 所有测试完成！\n');
  } catch (error) {
    console.error('❌ 测试过程中出错:', error);
  }
}

testGGXAPI();
