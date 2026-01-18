const { assert, expect } = require("chai")
const { network, deployments, ethers, getNamedAccounts } = require("hardhat")
const {
    developmentChains,
    networkConfig,
} = require("../../helper-hardhat-config")

!developmentChains.includes(network.name)
    ? describe.skip
    : describe("Raffle Uint Tests", function () {
          // 定义参数
          let raffle,
              vrfCoordinatorV2Mock,
              raffleEntranceFee,
              deployer,
              interval
          const chainId = network.config.chainId

          beforeEach(async function () {
              console.log("----------------测试前执行---------------------")
              //   accounts = await ethers.getSigners()
              //   deployer = accounts[0]
              deployer = (await getNamedAccounts()).deployer
              await deployments.fixture(["all"]) // 部署合约
              const deployerSigner = await ethers.getSigner(deployer)
              const raffleDeloyment = await deployments.get("Raffle")
              const mockDeployment = await deployments.get(
                  "VRFCoordinatorV2_5Mock",
              )
              raffle = await ethers.getContractAt(
                  "Raffle",
                  raffleDeloyment.address,
                  deployerSigner,
              )
              vrfCoordinatorV2Mock = await ethers.getContractAt(
                  "VRFCoordinatorV2_5Mock",
                  mockDeployment.address,
                  deployerSigner,
              )

              console.log("raffle.address:", raffle.address)
              console.log(
                  "vrfCoordinatorV2_5Mock.address:",
                  vrfCoordinatorV2Mock.address,
              )
              raffleEntranceFee = await raffle.getEntranceFee()
              interval = await raffle.getInterval()
              console.log("参数：", raffleEntranceFee, interval, chainId)
              console.log("----------------测试前执行结束---------------------")
          })

          describe("contructor", function () {
              it("initializes the raffle correctly", async function () {
                  // 校验彩票状态
                  const raffleState = await raffle.getRaffleState()
                  assert.equal(raffleState.toString(), "0")
                  // 校验彩票开奖时间
                  assert.equal(
                      interval.toString(),
                      networkConfig[chainId]["keepersUpdateInterval"],
                  )
              })
          })

          describe("enterRaffle", function () {
              // 回滚 当你没有支付足够的金额
              it("revert when you don't pay enough", async function () {
                  await expect(raffle.enterRaffle()).to.be.reverted
              })

              // 记录玩家信息 当玩家进入的时候
              it("records players when they enter", async function () {
                  const deployerSigner = await ethers.getSigner(deployer)
                  console.log("deployer.address:", deployerSigner.address)
                  await raffle.enterRaffle({ value: raffleEntranceFee })
                  const playerFromContract = await raffle.getPlayer(0)
                  assert.equal(playerFromContract, deployerSigner.address)
              })

              // 触发事件 当进入之后
              it("emits event on enter", async function () {
                  await expect(
                      raffle.enterRaffle({ value: raffleEntranceFee }),
                  ).to.emit(raffle, "RaffleEnter")
              })

              // 不允许开始游戏，当彩票正在计算的时候
              it("doesn't allow entrance when raffle is calculating", async function () {
                  await raffle.enterRaffle({ value: raffleEntranceFee })
                  // 快进时间
                  await network.provider.send("evm_increaseTime", [
                      interval.toNumber() + 1,
                  ])
                  await network.provider.send("evm_mine", [])
                  // 触发performUpkeep
                  await raffle.setRaffleState(1)
                  // 此时状态为 calculating
                  await expect(raffle.enterRaffle({ value: raffleEntranceFee }))
                      .to.be.reverted
              })
          })

          describe("checkUpkeep", function () {
              it("return false if people haven't sent any ETH", async function () {
                  await network.provider.send("evm_increaseTime", [
                      interval.toNumber() + 1,
                  ])
                  await network.provider.send("evm_mine", [])
                  const { upkeepNeeded } = await raffle.checkUpkeep([])
                  assert(!upkeepNeeded)
              })
              it("return false if raffle isn't open", async function () {
                  await raffle.enterRaffle({ value: raffleEntranceFee })
                  await network.provider.send("evm_increaseTime", [
                      interval.toNumber() + 1,
                  ])
                  await network.provider.send("evm_mine", [])
                  //   await raffle.performUpkeep([])
                  //   const raffleState = await raffle.getRaffleState()
                  await raffle.setRaffleState(1)
                  const { upkeepNeeded } = await raffle.callStatic.checkUpkeep(
                      [],
                  )
                  //   assert.equal(raffleState.toString(), "1")
                  assert(!upkeepNeeded)
              })
              it("return false if enough time hasn't passed", async function () {
                  await raffle.enterRaffle({ value: raffleEntranceFee })
                  await network.provider.send("evm_increaseTime", [
                      interval.toNumber() - 5,
                  ])
                  await network.provider.send("evm_mine", [])
                  const { upkeepNeeded } = await raffle.callStatic.checkUpkeep(
                      [],
                  )
                  assert(!upkeepNeeded)
              })
              it("return true if enough time has passed,has players,eth, and is open", async function () {
                  await raffle.enterRaffle({ value: raffleEntranceFee })
                  await network.provider.send("evm_increaseTime", [
                      interval.toNumber() + 1,
                  ])
                  await network.provider.send("evm_mine", [])
                  const { upkeepNeeded } = await raffle.callStatic.checkUpkeep(
                      [],
                  )
                  assert(upkeepNeeded)
              })
          })

          describe("performUpkeep", function () {
              it("can only run if checkupkeep is true", async function () {
                  await raffle.enterRaffle({ value: raffleEntranceFee })
                  await network.provider.send("evm_increaseTime", [
                      interval.toNumber() + 1,
                  ])
                  await network.provider.send("evm_mine", [])

                  const tx = await raffle.performUpkeep("0x", {
                      gasLimit: 1000000,
                  })
                  assert(tx)
              })

              it("reverts when checkupkeep is false", async function () {
                  await expect(raffle.performUpkeep([])).to.be.reverted
              })

              it("updates the raffle state and emits a requestId", async function () {
                  await raffle.enterRaffle({ value: raffleEntranceFee })
                  await network.provider.send("evm_increaseTime", [
                      interval.toNumber() + 1,
                  ])
                  await network.provider.send("evm_mine", [])
                  const txResponse = await raffle.performUpkeep("0x", {
                      gasLimit: 5000000,
                  })
                  const txReceipt = await txResponse.wait(1)
                  console.log("txReceipt:", txReceipt)
                  const raffleState = await raffle.getRaffleState()
                  assert.equal(raffleState.toString(), "1")
                  const requestId = txReceipt.events[1].args.requestId
                  console.log("requestId:", requestId)
                  assert(requestId.toNumber() > 0)
              })
          })

        //   describe("fulfillRandomWords", function () {
        //       beforeEach(async function () {
        //           await raffle.enterRaffle({ value: raffleEntranceFee })
        //           await network.provider.send("evm_increaseTime", [
        //               interval.toNumber() + 1,
        //           ])
        //           await network.provider.send("evm_mine", [])
        //       })
        //       it("can only be called after performUpkeep", async function () {
        //           await expect(
        //               vrfCoordinatorV2Mock.fulfillRandomWords(
        //                   0,
        //                   raffle.address,
        //               ),
        //           ).to.be.revertedWith("nonexistent request")
        //           await expect(
        //               vrfCoordinatorV2Mock.fulfillRandomWords(
        //                   1,
        //                   raffle.address,
        //               ),
        //           ).to.be.revertedWith("nonexistent request")
        //       })
        //       it("picks a winner, resets the lottery, and sends money", async function () {
        //           const additionalEntrants = 3
        //           const startingIndex = 1
        //           for (
        //               let i = startingIndex;
        //               i < startingIndex + additionalEntrants;
        //               i++
        //           ) {
        //               const connectedRaffle = raffle.connect(accounts[i])
        //               await connectedRaffle.enterRaffle({
        //                   value: raffleEntranceFee,
        //               })
        //           }
        //           const startingTimeStamp = await raffle.getLastTimeStamp()

        //           // 模拟performUpkeep -》 fulfillRandomWords流程
        //           await new Promise(async (resolveConfig, reject) => {
        //               raffle.once("WinnerPicked", async () => {
        //                   console.log("WinnerPicked event fired!")
        //                   try {
        //                       const recentWinner =
        //                           await raffle.getRecentWinner()
        //                       const raffleState = await raffle.getRaffleState()
        //                       const endingTimeStamp =
        //                           await raffle.getLastTimeStamp()
        //                       const numPlayers =
        //                           await raffle.getNumberOfPlayers()
        //                       const winnerBalance =
        //                           await ethers.provider.getBalance(
        //                               accounts[1].address,
        //                           )
        //                       // 校验状态重置
        //                       assert.equal(numPlayers.toString(), "0")
        //                       assert.equal(raffleState.toString(), "0")
        //                       assert(endingTimeStamp > startingTimeStamp)
        //                       // 校验中奖者余额
        //                       assert.equal(
        //                           winnerBalance.toString(),
        //                           startingBalance
        //                               .add(
        //                                   raffleEntranceFee
        //                                       .mul(additionalEntrants)
        //                                       .add(raffleEntranceFee),
        //                               )
        //                               .toString(),
        //                       )
        //                       resolve()
        //                   } catch (error) {
        //                       reject(error)
        //                   }
        //               })

        //               // 触发 performUpkeep
        //               const tx = await raffle.performUpkeep([])
        //               const txReceipt = await tx.wait(1)
        //               const startingBalance = await ethers.provider.getBalance(
        //                   accounts[1].address,
        //               )
        //               // 触发fulfillRandomWords
        //               await vrfCoordinatorV2Mock.fulfillRandomWords(
        //                   txReceipt.events[1].args.requestId,
        //                   raffle.address,
        //               )
        //           })
        //       })
        //   })
      })
