const { assert, expect } = require("chai")
const { getNamedAccounts,deployments, ethers, network } = require("hardhat")
const { developmentChains } = require("../../helper-hardhat-config")

developmentChains.includes(network.name)
    ? describe.skip
    : describe("Raffle Staging Tests", function () {
          // 核心修复：设置整个测试套件的超时时间（5分钟）
          this.timeout(300000) // 300000ms = 5分钟
          let raffle, deployer, raffleEntranceFee
          beforeEach(async function () {
              deployer = (await getNamedAccounts()).deployer
              const deployerSigner = await ethers.getSigner(deployer)
              const raffleDeployment = await deployments.get("Raffle")
              raffle = await ethers.getContractAt(
                  "Raffle",
                  raffleDeployment.address,
                  deployerSigner
              )
              raffleEntranceFee = await raffle.getEntranceFee()
          })

          describe("fulfillRandomWords", function () {
              it("works with live Chainlink Keepers and Chainlink VRF, we get a random winner", async function () {
                  // enter the raffle
                  console.log("Setting up test...")
                  const startTimeStamp = await raffle.getLastTimeStamp()
                  const accounts = await ethers.getSigners()
                  const winnerStartingBalance=await accounts[0].getBalance()

                  console.log("Setting up Listener...")
                  await new Promise(async (resolve, reject) => {
                      // setup listener before we enter the raffle
                      // Just in case the blockchain moves REALLY fast
                      raffle.once("WinnerPicked", async () => {
                          console.log("WinnerPicked event fired!")
                          try {
                              // add our asserts here
                              const recentWinner =
                                  await raffle.getRecentWinner()
                              const raffleState = await raffle.getRaffleState()
                              const winnerEndingBalance =
                                  await accounts[0].getBalance()
                              const endingTimeStamp =
                                  await raffle.getLastTimeStamp()

                              await expect(raffle.getPlayer(0)).to.be.reverted
                              assert.equal(recentWinner, accounts[0].address)
                              assert.equal(raffleState, 0)
                            //   assert.equal(
                            //       winnerEndingBalance.toString(),
                            //       winnerStartingBalance
                            //           .add(raffleEntranceFee)
                            //           .toString(),
                            //   )
                              assert(endingTimeStamp > startTimeStamp)
                              resolve()
                          } catch (error) {
                              console.log(error)
                              reject(error)
                          }
                      })
                  // then entering the raffle
                  console.log("Entering Raffle...")
                  const tx=await raffle.enterRaffle({value:raffleEntranceFee})
                  await tx.wait(1)
                  console.log("OK, time to wait...")
                  })
              })
          })
      })
